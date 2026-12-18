import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { normalizePhone, type OtpRequestResponse, type OtpVerifyResponse } from "@trazagro/shared";
import type { Db } from "./db";
import { DEFAULT_LIMITS, fixedWindow, type RateLimits } from "./rateLimit";

export interface SmsSender {
  /** False when the code was not really sent (development); the code is then returned to the app. */
  readonly delivers: boolean;
  send(phone: string, text: string): Promise<void>;
}

/** Development sender: prints the code in the server console instead of sending an SMS. */
export const consoleSms: SmsSender = {
  delivers: false,
  async send(phone, text) {
    console.log(`[SMS → ${phone}] ${text}`);
  },
};

/**
 * Hablame (Colombia) SMS, API v5. Shape taken from the public guides (POST /api/sms/v5/send, header X-Hablame-Key,
 * body { priority, messages: [{ to, text }] }); confirm it against the docs in the Hablame account before going live.
 * `priority: true` sends it as transactional (codes must arrive in seconds).
 */
export function hablameSms(apiKey: string, url = "https://www.hablame.co/api/sms/v5/send"): SmsSender {
  return {
    delivers: true,
    async send(phone, text) {
      const to = phone.replace(/\D/g, ""); // +573001234567 -> 573001234567
      const res = await fetch(url, {
        method: "POST",
        headers: { "X-Hablame-Key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ priority: true, messages: [{ to, text }] }),
      });
      if (!res.ok) throw new Error(`Hablame respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
    },
  };
}

/** The session lasts this long without use; every sync renews it (POST /auth/refresh), so active users never re-enter. */
export const SESSION_TTL = "180d";

const CODE_TTL_MS = 5 * 60_000;
const RESEND_AFTER_MS = 60_000;
const MAX_ATTEMPTS = 5;

const PhoneBody = z.object({ phone: z.string().min(7).max(20) });
const VerifyBody = PhoneBody.extend({ code: z.string().regex(/^\d{6}$/), fullName: z.string().max(80).optional() });

/**
 * Checks an SMS code and uses it up (one use, 5 tries, 5 minutes). Undefined when it is right; otherwise the answer
 * to send. The admin panel logs in with the same codes (admin.ts).
 */
export async function consumeCode(db: Db, secret: string, phone: string, code: string): Promise<{ status: number; error: string } | undefined> {
  const [row] = await db.query<{ code_hash: string; expires_at: Date; attempts: number }>(
    "SELECT code_hash, expires_at, attempts FROM otp_codes WHERE phone = $1", [phone],
  );
  if (!row || new Date(row.expires_at).getTime() < Date.now()) return { status: 401, error: "El código venció. Pide uno nuevo." };
  if (row.attempts >= MAX_ATTEMPTS) return { status: 429, error: "Demasiados intentos. Pide un código nuevo." };
  const expected = createHmac("sha256", secret).update(`${phone}:${code}`).digest("hex");
  if (!timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(expected))) {
    await db.query("UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = $1", [phone]);
    return { status: 401, error: "Código incorrecto" };
  }
  await db.query("DELETE FROM otp_codes WHERE phone = $1", [phone]);
  return undefined;
}

export function authRoutes(app: FastifyInstance, db: Db, sms: SmsSender, secret: string, limits: RateLimits = DEFAULT_LIMITS) {
  const requestLimit = fixedWindow(limits.otpRequest.max, limits.otpRequest.windowMs);
  const verifyLimit = fixedWindow(limits.otpVerify.max, limits.otpVerify.windowMs);
  const tooMany = (wait: number) => ({ error: `Demasiados intentos desde esta conexión. Intenta en ${Math.ceil(wait / 60)} minutos.` });
  const hash = (phone: string, code: string) => createHmac("sha256", secret).update(`${phone}:${code}`).digest("hex");

  app.post("/auth/otp/request", async (req, reply) => {
    const wait = requestLimit.hit(req.ip);
    if (wait) return reply.code(429).header("retry-after", String(wait)).send(tooMany(wait));
    const body = PhoneBody.safeParse(req.body);
    const phone = body.success ? normalizePhone(body.data.phone) : undefined;
    if (!phone) return reply.code(400).send({ error: "Número de celular no válido" });

    const [last] = await db.query<{ created_at: Date }>("SELECT created_at FROM otp_codes WHERE phone = $1", [phone]);
    if (last && Date.now() - new Date(last.created_at).getTime() < RESEND_AFTER_MS) {
      return reply.code(429).send({ error: "Espera un minuto para pedir otro código" });
    }
    // Daily caps: per number (someone flooding a phone) and for the whole service (the SMS bill).
    const perPhone = limits.smsPerPhonePerDay ?? DEFAULT_LIMITS.smsPerPhonePerDay!;
    const perDay = limits.smsPerDay ?? DEFAULT_LIMITS.smsPerDay!;
    const [sent] = await db.query<{ mine: number; total: number }>(
      `SELECT COUNT(*) FILTER (WHERE phone = $1)::int AS mine, COUNT(*)::int AS total FROM sms_log WHERE sent_at > now() - interval '24 hours'`, [phone]);
    const mine = sent?.mine ?? 0;
    const all = sent?.total ?? 0;
    if (mine >= perPhone) return reply.code(429).send({ error: "Ya pediste muchos códigos hoy para este número. Intenta mañana o escríbenos por WhatsApp." });
    if (all >= perDay) {
      req.log.error({ all }, "Tope diario de SMS alcanzado: revisar si es un ataque");
      return reply.code(503).send({ error: "No podemos enviar más códigos por hoy. Intenta en unas horas." });
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await db.query(
      `INSERT INTO otp_codes (phone, code_hash, expires_at, attempts, created_at) VALUES ($1, $2, $3, 0, now())
       ON CONFLICT (phone) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0, created_at = now()`,
      [phone, hash(phone, code), new Date(Date.now() + CODE_TTL_MS)],
    );
    // No accents: plain text always fits in one SMS (an accent can make it bill as two).
    try {
      await sms.send(phone, `Tu codigo de TrazAgro es ${code}. Vence en 5 minutos. No lo compartas.`);
    } catch (err) {
      req.log.error({ err }, "SMS no enviado");
      await db.query("DELETE FROM otp_codes WHERE phone = $1", [phone]); // let them ask again right away
      return reply.code(502).send({ error: "No pudimos enviar el SMS. Intenta de nuevo en un momento." });
    }
    await db.query("DELETE FROM sms_log WHERE sent_at < now() - interval '2 days'");
    await db.query("INSERT INTO sms_log (phone) VALUES ($1)", [phone]);
    const res: OtpRequestResponse = sms.delivers ? { ok: true } : { ok: true, devCode: code };
    return res;
  });

  app.post("/auth/otp/verify", async (req, reply) => {
    const wait = verifyLimit.hit(req.ip);
    if (wait) return reply.code(429).header("retry-after", String(wait)).send(tooMany(wait));
    const body = VerifyBody.safeParse(req.body);
    const phone = body.success ? normalizePhone(body.data.phone) : undefined;
    if (!body.success || !phone) return reply.code(400).send({ error: "Datos no válidos" });

    const bad = await consumeCode(db, secret, phone, body.data.code);
    if (bad) return reply.code(bad.status).send({ error: bad.error });
    const [user] = await db.query<{ id: string; phone: string; full_name: string | null; token_version: number }>(
      `INSERT INTO users (phone, full_name) VALUES ($1, $2)
       ON CONFLICT (phone) DO UPDATE SET full_name = COALESCE(users.full_name, EXCLUDED.full_name)
       RETURNING id, phone, full_name, token_version`,
      [phone, body.data.fullName ?? null],
    );
    const res: OtpVerifyResponse = {
      token: app.jwt.sign({ sub: user!.id, phone, v: user!.token_version }, { expiresIn: SESSION_TTL }),
      user: { id: user!.id, phone: user!.phone, fullName: user!.full_name ?? undefined },
    };
    return res;
  });

  /** A fresh session for a valid one: the app calls it after syncing, so the 6 months count from the last use. */
  app.post("/auth/refresh", { preHandler: app.authenticate }, async (req) => {
    const { sub, phone, v } = req.user;
    return { token: app.jwt.sign({ sub, phone, v: v ?? 0 }, { expiresIn: SESSION_TTL }) };
  });

  /** Ends every session of the account (a lost or stolen phone); this phone signs out too. */
  app.post("/auth/logout-all", { preHandler: app.authenticate }, async (req) => {
    await db.query("UPDATE users SET token_version = token_version + 1 WHERE id = $1", [req.user.sub]);
    return { ok: true };
  });
}
