/**
 * TrazAgro plans: price, limits and Tienda discount. One source for Suscripción, the limit checks and the Tienda.
 * Pricing decided on 8 dic 2026 (tabla intermedia). The GPS service is not part of any plan: it is sold apart,
 * per collar and per month (GPS_MONTHLY), in the Tienda or directly by an advisor.
 * `animals` / `farms` = null means unlimited. The farm used for testing (demo) never counts.
 */
export type PlanId = "gratis" | "esencial" | "pro" | "empresarial" | "gremio";

export interface Plan {
  id: PlanId;
  name: string;
  /** COP per month (0 = free). With `per`, the price is per that unit (e.g. per producer). */
  month: number;
  from?: boolean;
  /** Unit the price is charged by, when it is not the whole account (e.g. "por productor"). */
  per?: string;
  animals: number | null;
  farms: number | null;
  /** Discount in the Tienda, in percent. */
  storeDiscount: number;
  /** VetConecta assistant questions per month (null = unlimited). */
  aiQuota: number | null;
  /** Remote consults with the technician/vet included per month (null = unlimited, 0 = paid per consult). */
  consults: number | null;
  desc: string;
}

/** GPS service, sold apart from the plans: COP per collar per month. */
export const GPS_MONTHLY = 10000;

/** Yearly payment = this many months (12 months of use). */
export const YEAR_MONTHS = 10;

export const PLAN_LIST: Plan[] = [
  { id: "gratis", name: "Gratis", month: 0, animals: 25, farms: 1, storeDiscount: 0, aiQuota: 10, consults: 0, desc: "Hasta 25 animales y 1 finca · fichas, salud, alertas y días de retiro · sin internet" },
  { id: "esencial", name: "Esencial", month: 49900, animals: 100, farms: 3, storeDiscount: 5, aiQuota: 100, consults: 0, desc: "Hasta 100 animales · equipo con roles · leche, costos, inventario y reportes · 5 % en la Tienda" },
  { id: "pro", name: "Pro", month: 99900, animals: 400, farms: 3, storeDiscount: 10, aiQuota: null, consults: 2, desc: "Hasta 400 animales · todo Esencial + mapa y potreros · 2 consultas al mes · 10 % en la Tienda" },
  { id: "empresarial", name: "Empresarial", month: 199900, animals: null, farms: null, storeDiscount: 12, aiQuota: null, consults: 4, desc: "Animales y fincas ilimitados · 4 consultas al mes · 12 % en la Tienda" },
  { id: "gremio", name: "Gremio / Asociación", month: 15000, from: true, per: "por productor", animals: null, farms: null, storeDiscount: 15, aiQuota: null, consults: null, desc: "Por convenio con asociaciones, comités y cooperativas · métricas agregadas · 15 % en la Tienda" },
];

export const PLANS: Record<PlanId, Plan> = Object.fromEntries(PLAN_LIST.map((p) => [p.id, p])) as Record<PlanId, Plan>;

/** The plan to move up to when a limit is reached. */
export const NEXT_PLAN: Record<PlanId, PlanId | undefined> = { gratis: "esencial", esencial: "pro", pro: "empresarial", empresarial: "gremio", gremio: undefined };

/** Days of the next plan given for free when the Gratis plan runs out of animals. */
export const TRIAL_DAYS = 30;

/** Smallest plan whose limits fit this many animals and farms. */
export function planFor(animals: number, farms: number): PlanId {
  return PLAN_LIST.filter((p) => !p.per).find((p) => (p.animals === null || animals <= p.animals) && (p.farms === null || farms <= p.farms))?.id ?? "empresarial";
}

/** Smallest account plan (not Gremio) that allows more than `farms` farms. */
export function planForMoreFarms(farms: number): PlanId {
  return PLAN_LIST.find((p) => !p.per && (p.farms === null || p.farms > farms))?.id ?? "gremio";
}
