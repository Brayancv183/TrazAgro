import type { SQLiteDatabase } from "expo-sqlite";
import { addDays, NEXT_PLAN, planInForce, PLANS, planForMoreFarms, shortDate, todayDay, trialInForce, TRIAL_DAYS, type FarmPlan, type Plan, type PlanId, type Role } from "@trazagro/shared";
import { countActive } from "../db/animales";
import { getPref, setPref } from "../db/repo";

/**
 * The account's plan on this phone. Payments arrive in phase 2: until then the plan is kept on the device
 * (default Gratis) and the limits only stop *new* farms or animals — existing data is never locked.
 */
export interface PlanState {
  plan: PlanId;
  /** Last day of the paid plan, when it has one. */
  until?: string;
  /** Free trial of a bigger plan, given once when Gratis runs out of animals. Left out while the paid plan is as big or bigger. */
  trial?: { plan: PlanId; until: string };
  trialUsed: boolean;
}

export async function getPlanState(db: SQLiteDatabase): Promise<PlanState> {
  const plan = ((await getPref(db, "plan")) as PlanId | undefined) ?? "gratis";
  let trial: PlanState["trial"];
  try { trial = JSON.parse((await getPref(db, "plan_trial")) ?? "null") ?? undefined; } catch { trial = undefined; }
  const used = await getPref(db, "plan_trial_used");
  const until = (await getPref(db, "plan_until")) || undefined;
  const known = PLANS[plan] ? plan : "gratis";
  const today = todayDay();
  if (trial && trial.until >= today && !trialInForce({ plan: known, until, trial }, today)) return { plan: known, until, trialUsed: used !== "0" };
  return { plan: known, until, trial, trialUsed: used === "1" || (used !== "0" && !!trial) };
}

/** The plan in force today: the bigger of the paid plan and an active trial. */
export function effectivePlan(s: PlanState, today = todayDay()): Plan {
  return planInForce(s, today);
}

/** The owner's plan on a farm of someone else, as of the last sync. `base` = active animals on this phone back then. */
export interface LocalFarmPlan extends FarmPlan { base: number }

/** The plan of a farm the person doesn't own; undefined when it is theirs or hasn't come from the server yet. */
export async function getFarmPlan(db: SQLiteDatabase, farmId: string): Promise<LocalFarmPlan | undefined> {
  if (!(await worksFor(db, farmId))) return undefined;
  try {
    return (JSON.parse((await getPref(db, "farm_plans")) ?? "[]") as LocalFarmPlan[]).find((p) => p.farmId === farmId);
  } catch { return undefined; }
}

/** The farm's plan today: a trial that ended since the last sync is over. */
export const farmPlanToday = (p: FarmPlan, today = todayDay()): Plan => PLANS[p.trial && p.trial.until < today ? "gratis" : p.plan] ?? PLANS.gratis;

/** Works on the farm without owning it. A farm with no role saved was created on this phone: it is the person's. */
async function worksFor(db: SQLiteDatabase, farmId: string): Promise<boolean> {
  const role = (await getPref(db, `role:${farmId}`)) as Role | undefined;
  return !!role && role !== "dueno";
}

const OWN = "f.is_demo = 0 AND NOT EXISTS (SELECT 1 FROM prefs p WHERE p.key = 'role:' || f.id AND p.value <> 'dueno')";

/** The person's own real farms and their active animals: the ones of a boss count on the boss's plan. */
async function usage(db: SQLiteDatabase) {
  const farms = (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM farms f WHERE ${OWN}`))?.n ?? 0;
  const animals = (await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM animals a JOIN farms f ON f.id = a.farm_id WHERE ${OWN} AND a.status = 'activo'`,
  ))?.n ?? 0;
  return { farms, animals };
}

export type LimitResult =
  | { ok: true; notice?: { title: string; text: string } }
  /** `askOwner`: the farm is someone else's, so only its owner can change the plan. */
  | { ok: false; title: string; text: string; need?: PlanId; askOwner?: AskOwner };

export interface AskOwner { farm: string; owner?: string }

/** Before creating a farm: Gratis allows 1, Esencial and Pro 3; more needs the next plan with room. */
export async function checkNewFarm(db: SQLiteDatabase): Promise<LimitResult> {
  const plan = effectivePlan(await getPlanState(db));
  const { farms } = await usage(db);
  if (plan.farms === null || farms < plan.farms) return { ok: true };
  const need = planForMoreFarms(farms);
  return {
    ok: false, need, title: "¡Uy, parece que estás creciendo!",
    text: `Ya manejas ${farms === 1 ? "1 finca" : `${farms} fincas`} y eso nos emociona. Tu plan ${plan.name} llega hasta ahí; para sumar otra finca, pasa al siguiente nivel.`,
  };
}

/**
 * Before registering an animal in a real farm. Passing the Gratis animal limit ends the free plan and gives
 * TRIAL_DAYS of the next plan as a gift (once). Over a paid plan's limit, new animals wait for the upgrade.
 */
export async function checkNewAnimal(db: SQLiteDatabase, farmId: string): Promise<LimitResult> {
  const demo = (await db.getFirstAsync<{ is_demo: number }>("SELECT is_demo FROM farms WHERE id = ?", farmId))?.is_demo;
  if (demo) return { ok: true };
  const today = todayDay();
  if (await worksFor(db, farmId)) {
    const fp = await getFarmPlan(db, farmId);
    // Not known yet, or with room: the server has the last word when it syncs.
    if (!fp || fp.room === null || (await countActive(db, farmId)) - fp.base < fp.room) return { ok: true };
    const farm = (await db.getFirstAsync<{ name: string }>("SELECT name FROM farms WHERE id = ?", farmId))?.name ?? "la finca";
    return {
      ok: false, title: `${farm} llegó al tope de su plan`, askOwner: { farm, owner: fp.owner },
      text: `El plan ${farmPlanToday(fp, today).name} de esta finca no tiene cupo para más animales. El plan lo maneja ${fp.owner ?? "el dueño"}: avísale para que lo cambie.`,
    };
  }
  const state = await getPlanState(db);
  const plan = effectivePlan(state, today);
  const { animals } = await usage(db);
  if (plan.animals === null || animals < plan.animals) return { ok: true };
  const next = NEXT_PLAN[plan.id];
  if (plan.id === "gratis" && !state.trialUsed && next) {
    const until = addDays(today, TRIAL_DAYS);
    await setPref(db, "plan_trial", JSON.stringify({ plan: next, until }));
    await setPref(db, "plan_trial_used", "1");
    return {
      ok: true,
      notice: {
        title: `¡Te regalamos ${TRIAL_DAYS} días del plan ${PLANS[next].name}!`,
        text: `Pasaste de ${plan.animals} animales, el tope del plan Gratis. Sigue registrando sin límite hasta ${PLANS[next].animals ?? "∞"} animales hasta el ${shortDate(until)}. Después eliges tu plan; tus datos nunca se bloquean.`,
      },
    };
  }
  return {
    ok: false, need: next, title: "¡Tu hato está creciendo!",
    text: `Ya tienes ${plan.animals} animales, el tope del plan ${plan.name}${state.trial && state.trial.until < today ? " (tu prueba gratis terminó)" : ""}. ¡Qué buena noticia! Para seguir registrando, es hora de pasar al siguiente nivel.`,
  };
}
