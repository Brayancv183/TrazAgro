import { addDays, canManageTeam, NEXT_PLAN, planInForce, PLANS, TRIAL_DAYS, trialInForce, todayDay, type FarmPlan, type Plan, type PlanId, type Role } from "@trazagro/shared";
import type { Db } from "./db";

/**
 * The account's plan as the server sees it: the source of truth for limits (the phone only mirrors it).
 * No row = Gratis. Paid plans are set here when a payment arrives (Google Play / convenio); until payments exist
 * they are set by hand. A trial of the next plan is given once, when Gratis runs out of animals (as in the app).
 */
export interface ServerPlan { plan: PlanId; until?: string; trial?: { plan: PlanId; until: string }; trialUsed: boolean }

type Row = { plan: string; until: string | null; trial_plan: string | null; trial_until: string | null; trial_used: boolean };

export async function planState(db: Db, userId: string): Promise<ServerPlan> {
  const [r] = await db.query<Row>("SELECT plan, until::text, trial_plan, trial_until::text, trial_used FROM subscriptions WHERE user_id = $1", [userId]);
  if (!r) return { plan: "gratis", trialUsed: false };
  const plan = (PLANS[r.plan as PlanId] ? r.plan : "gratis") as PlanId;
  return {
    plan, until: r.until ?? undefined, trialUsed: r.trial_used,
    trial: r.trial_plan && r.trial_until ? { plan: r.trial_plan as PlanId, until: r.trial_until } : undefined,
  };
}

/** The plan in force today: the bigger of the paid plan (Gratis past its date) and an active trial. */
export function effective(s: ServerPlan, today = todayDay()): Plan {
  return planInForce(s, today);
}

export async function planOf(db: Db, userId: string): Promise<Plan> {
  return effective(await planState(db, userId));
}

/** Gives the one-time trial of the next plan; returns it, or undefined when it was already used. */
export async function startTrial(db: Db, userId: string): Promise<Plan | undefined> {
  const s = await planState(db, userId);
  const next = NEXT_PLAN.gratis;
  if (s.trialUsed || s.plan !== "gratis" || !next) return undefined;
  await db.query(
    `INSERT INTO subscriptions (user_id, plan, trial_plan, trial_until, trial_used) VALUES ($1, 'gratis', $2, $3, true)
     ON CONFLICT (user_id) DO UPDATE SET trial_plan = EXCLUDED.trial_plan, trial_until = EXCLUDED.trial_until, trial_used = true`,
    [userId, next, addDays(todayDay(), TRIAL_DAYS)],
  );
  return PLANS[next];
}

export async function ownerOf(db: Db, farmId: string): Promise<string | undefined> {
  const [r] = await db.query<{ user_id: string }>("SELECT user_id FROM farm_members WHERE farm_id = $1 AND role = 'dueno'", [farmId]);
  return r?.user_id;
}

/** Active animals across all the farms an account owns (the test farm never reaches the server). */
export async function activeAnimals(db: Db, ownerId: string): Promise<number> {
  const [r] = await db.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM records r JOIN farm_members m ON m.farm_id = r.farm_id AND m.role = 'dueno'
     WHERE m.user_id = $1 AND r.table_name = 'animals' AND COALESCE(r.payload->>'status', 'activo') = 'activo'`, [ownerId]);
  return r?.n ?? 0;
}

/**
 * Room for one more active animal in a farm, counted on the owner's plan. Over the Gratis limit the trial starts
 * (once); over any other limit the animal is refused. Data already stored is never locked.
 */
export async function roomForAnimal(db: Db, farmId: string): Promise<string | undefined> {
  const owner = await ownerOf(db, farmId);
  if (!owner) return undefined;
  const plan = await planOf(db, owner);
  if (plan.animals === null || (await activeAnimals(db, owner)) < plan.animals) return undefined;
  if (plan.id === "gratis" && (await startTrial(db, owner))) return undefined;
  return `El plan ${plan.name} de esta finca permite ${plan.animals} animales activos. Lo que ya está guardado sigue intacto; para subir más, el dueño debe cambiar de plan.`;
}

/** The plan behind a farm, for someone who works on it without owning it: the owner's, with the room left. */
export async function farmPlan(db: Db, farmId: string, role: Role): Promise<FarmPlan | undefined> {
  const owner = await ownerOf(db, farmId);
  if (!owner) return undefined;
  const today = todayDay();
  const s = await planState(db, owner);
  const plan = effective(s, today);
  // Passing Gratis starts the owner's one-time trial (roomForAnimal), so that room counts too.
  const limit = plan.id === "gratis" && !s.trialUsed && s.plan === "gratis" ? PLANS[NEXT_PLAN.gratis!].animals : plan.animals;
  const [u] = await db.query<{ full_name: string | null }>("SELECT full_name FROM users WHERE id = $1", [owner]);
  const trial = canManageTeam(role) ? trialInForce(s, today) ?? (plan.id === "gratis" ? s.trial : undefined) : undefined;
  return {
    farmId, owner: u?.full_name ?? undefined, plan: plan.id, trial,
    room: limit === null ? null : Math.max(0, limit - (await activeAnimals(db, owner))),
  };
}

/** Room for one more farm owned by this account. */
export async function roomForFarm(db: Db, userId: string): Promise<string | undefined> {
  const plan = await planOf(db, userId);
  if (plan.farms === null) return undefined;
  const [r] = await db.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM farm_members WHERE user_id = $1 AND role = 'dueno'", [userId]);
  if ((r?.n ?? 0) < plan.farms) return undefined;
  return `El plan ${plan.name} permite ${plan.farms === 1 ? "1 finca" : `${plan.farms} fincas`}. Para guardar otra en la nube, cambia de plan.`;
}
