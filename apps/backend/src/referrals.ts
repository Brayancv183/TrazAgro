import { createHmac, randomInt } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  addDays, inviteUrl, isReferralCode, normalizeReferralCode, REFERRAL_ALPHABET, REFERRAL_DAYS, REFERRAL_ENTER_DAYS,
  REFERRAL_MIN_ANIMALS, todayDay, type ReferralInfo,
} from "@trazagro/shared";
import type { Db } from "./db";
import { activeAnimals, planState } from "./plans";
import { fixedWindow } from "./rateLimit";
import { APP_URL } from "./share";

/**
 * «Invita a un vecino»: every account has its own code. A new account (first REFERRAL_ENTER_DAYS days) can write the
 * code of whoever invited it; once it has REFERRAL_MIN_ANIMALS active animals, both get REFERRAL_DAYS free.
 * Rules against abuse, kept by phone number (as an HMAC tag) so reinstalling or deleting the account changes nothing:
 * - a phone enters a code only once, ever;
 * - a phone earns one free month only, ever (REFERRAL_MAX_MONTHS), as the invited or as the one who invites.
 */

/** Key of the phone tags. Set from the server secret when the routes start; it must not change (like JWT_SECRET). */
let tagKey = "trazagro-referral-dev";
const phoneTag = (phone: string) => createHmac("sha256", tagKey).update(`referral:${phone}`).digest("hex");

async function phoneOf(db: Db, userId: string): Promise<string | undefined> {
  const [u] = await db.query<{ phone: string }>("SELECT phone FROM users WHERE id = $1", [userId]);
  return u?.phone;
}

/** The one free month of a phone: gives it only the first time (atomic, so two rewards at once can't both pay). */
async function grantOnce(db: Db, userId: string): Promise<boolean> {
  const phone = await phoneOf(db, userId);
  if (!phone) return false;
  const [first] = await db.query("INSERT INTO referral_earned (phone_tag) VALUES ($1) ON CONFLICT DO NOTHING RETURNING phone_tag", [phoneTag(phone)]);
  if (!first) return false;
  // A plan with no end date has nothing to extend: the days are kept, not lost, until it has one (applySavedDays).
  if (!(await giveFreeDays(db, userId, REFERRAL_DAYS))) await db.query("UPDATE subscriptions SET saved_days = saved_days + $2 WHERE user_id = $1", [userId, REFERRAL_DAYS]);
  return true;
}

/** Gives the free days that were waiting, once the plan has an end date or goes back to Gratis. Call it after a plan change. */
export async function applySavedDays(db: Db, userId: string): Promise<void> {
  await db.tx(async (t) => {
    const [r] = await t.query<{ saved_days: number }>("SELECT saved_days FROM subscriptions WHERE user_id = $1 FOR UPDATE", [userId]);
    if (r?.saved_days && (await giveFreeDays(t, userId, r.saved_days))) await t.query("UPDATE subscriptions SET saved_days = 0 WHERE user_id = $1", [userId]);
  });
}

const newCode = () => Array.from({ length: 6 }, () => REFERRAL_ALPHABET[randomInt(REFERRAL_ALPHABET.length)]).join("");

/** The account's code, made the first time it is asked for. */
export async function referralCode(db: Db, userId: string): Promise<string> {
  const [have] = await db.query<{ code: string }>("SELECT code FROM referral_codes WHERE user_id = $1", [userId]);
  if (have) return have.code;
  for (let i = 0; i < 8; i++) {
    const code = newCode();
    const [row] = await db.query<{ code: string }>(
      "INSERT INTO referral_codes (user_id, code) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING code", [userId, code]);
    if (row) return row.code;
    // Either the code was taken (try another) or another request just made this account's code.
    const [again] = await db.query<{ code: string }>("SELECT code FROM referral_codes WHERE user_id = $1", [userId]);
    if (again) return again.code;
  }
  throw new Error("No se pudo crear el código");
}

/**
 * Adds free days to an account: a paid plan with an end date goes on for longer; on Gratis it is a month of Esencial
 * (or longer, if one is running). It never uses up the one-time trial of passing the Gratis limit.
 * A paid plan with no end date has nothing to extend: returns false.
 */
export async function giveFreeDays(db: Db, userId: string, days: number): Promise<boolean> {
  const s = await planState(db, userId);
  const today = todayDay();
  if (s.plan !== "gratis") {
    if (!s.until) return false;
    await db.query("UPDATE subscriptions SET until = $2, updated_at = now() WHERE user_id = $1", [userId, addDays(s.until > today ? s.until : today, days)]);
    return true;
  }
  const running = s.trial && s.trial.until >= today ? s.trial : undefined;
  await db.query(
    `INSERT INTO subscriptions (user_id, plan, trial_plan, trial_until) VALUES ($1, 'gratis', $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET trial_plan = EXCLUDED.trial_plan, trial_until = EXCLUDED.trial_until, updated_at = now()`,
    [userId, running?.plan ?? "esencial", addDays(running?.until ?? today, days)],
  );
  return true;
}

/**
 * Pays the reward once the invited account has REFERRAL_MIN_ANIMALS active animals: each of the two gets REFERRAL_DAYS
 * free if their phone never earned its month before. Safe to call often: each invitation pays only once.
 */
export async function rewardReferral(db: Db, inviteeId: string): Promise<boolean> {
  const [r] = await db.query<{ inviter: string }>("SELECT inviter FROM referrals WHERE invitee = $1 AND rewarded_at IS NULL", [inviteeId]);
  if (!r || (await activeAnimals(db, inviteeId)) < REFERRAL_MIN_ANIMALS) return false;
  return db.tx(async (t) => {
    const [won] = await t.query<{ inviter: string }>(
      "UPDATE referrals SET rewarded_at = now() WHERE invitee = $1 AND rewarded_at IS NULL RETURNING inviter", [inviteeId]);
    if (!won) return false;
    await grantOnce(t, inviteeId);
    if (await grantOnce(t, won.inviter)) await t.query("UPDATE referrals SET inviter_paid = true WHERE invitee = $1", [inviteeId]);
    return true;
  });
}

const Enter = z.object({ code: z.string().min(4).max(20) });

export function referralRoutes(app: FastifyInstance, db: Db, secret?: string) {
  if (secret) tagKey = secret;
  const tries = fixedWindow(10, 3_600_000);

  async function info(userId: string): Promise<ReferralInfo> {
    const code = await referralCode(db, userId);
    const [counts] = await db.query<{ invited: number; rewarded: number }>(
      "SELECT COUNT(*)::int AS invited, COUNT(*) FILTER (WHERE inviter_paid)::int AS rewarded FROM referrals WHERE inviter = $1", [userId]);
    const [mine] = await db.query<{ code: string | null; rewarded: boolean }>(
      `SELECT c.code, r.rewarded_at IS NOT NULL AS rewarded FROM referrals r LEFT JOIN referral_codes c ON c.user_id = r.inviter
       WHERE r.invitee = $1`, [userId]);
    const [user] = await db.query<{ young: boolean; phone: string }>(
      `SELECT phone, created_at > now() - make_interval(days => $2) AS young FROM users WHERE id = $1`, [userId, REFERRAL_ENTER_DAYS]);
    const tag = user ? phoneTag(user.phone) : "";
    const [used] = await db.query("SELECT 1 FROM referral_used_phones WHERE phone_tag = $1", [tag]);
    const [earned] = await db.query("SELECT 1 FROM referral_earned WHERE phone_tag = $1", [tag]);
    const [plan] = await db.query<{ saved_days: number }>("SELECT saved_days FROM subscriptions WHERE user_id = $1", [userId]);
    return {
      savedDays: plan?.saved_days || undefined,
      code, url: inviteUrl(APP_URL, code), invited: counts?.invited ?? 0, rewarded: counts?.rewarded ?? 0,
      invitedBy: mine ? { code: mine.code ?? "", rewarded: mine.rewarded } : undefined,
      canEnter: !mine && !used && !!user?.young, earned: !!earned,
    };
  }

  app.get("/me/referral", { onRequest: [app.authenticate] }, async (req) => info(req.user.sub));

  app.post("/me/referral", { onRequest: [app.authenticate] }, async (req, reply) => {
    const userId = req.user.sub;
    if (tries.hit(userId)) return reply.code(429).send({ error: "Muchos intentos. Prueba más tarde." });
    const body = Enter.safeParse(req.body);
    const code = body.success ? normalizeReferralCode(body.data.code) : "";
    if (!isReferralCode(code)) return reply.code(400).send({ error: "El código tiene 6 letras y números, por ejemplo TERA27." });
    const now = await info(userId);
    if (now.invitedBy) return reply.code(409).send({ error: "Ya pusiste el código de quien te invitó." });
    if (!now.canEnter) {
      return reply.code(403).send({ error: `El código de invitación se pone una sola vez por celular, en los primeros ${REFERRAL_ENTER_DAYS} días de la cuenta.` });
    }
    const [owner] = await db.query<{ user_id: string }>("SELECT user_id FROM referral_codes WHERE code = $1", [code]);
    if (!owner) return reply.code(404).send({ error: "No encontramos ese código. Revísalo con quien te invitó." });
    if (owner.user_id === userId) return reply.code(400).send({ error: "Ese es tu propio código: compártelo con un vecino." });
    // Two people can't invite each other to win twice.
    const [back] = await db.query("SELECT 1 FROM referrals WHERE invitee = $1 AND inviter = $2", [owner.user_id, userId]);
    if (back) return reply.code(400).send({ error: "Esa persona entró con tu código: no pueden invitarse entre los dos." });
    // The phone is marked first: two requests at once, or the same phone with a new account, can't enter another code.
    const phone = await phoneOf(db, userId);
    const linked = await db.tx(async (t) => {
      const [mark] = await t.query("INSERT INTO referral_used_phones (phone_tag) VALUES ($1) ON CONFLICT DO NOTHING RETURNING phone_tag", [phoneTag(phone ?? userId)]);
      if (!mark) return false;
      await t.query("INSERT INTO referrals (invitee, inviter) VALUES ($1, $2) ON CONFLICT DO NOTHING", [userId, owner.user_id]);
      return true;
    });
    if (!linked) return reply.code(409).send({ error: "Este celular ya usó un código de invitación." });
    await rewardReferral(db, userId);
    return info(userId);
  });
}
