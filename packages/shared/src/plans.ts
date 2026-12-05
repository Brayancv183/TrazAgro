/**
 * TrazAgro plans: price, limits and Tienda discount. One source for Suscripción, the limit checks and the Tienda.
 * Prices are the business plan's (PLAN.md §7); change them here when the pricing decision is final.
 * `animals` / `farms` = null means unlimited. The farm used for testing (demo) never counts.
 */
export type PlanId = "gratis" | "esencial" | "pro" | "gremio";

export interface Plan {
  id: PlanId;
  name: string;
  /** COP per month (0 = free). */
  month: number;
  from?: boolean;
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

export const PLAN_LIST: Plan[] = [
  { id: "gratis", name: "Gratis", month: 0, animals: 20, farms: 3, storeDiscount: 0, aiQuota: 10, consults: 0, desc: "Hasta 20 animales · fichas, salud, alertas y días de retiro · sin internet" },
  { id: "esencial", name: "Esencial", month: 49000, animals: 50, farms: 3, storeDiscount: 5, aiQuota: 100, consults: 0, desc: "Hasta 50 animales · leche, costos, inventario y reportes · 5 % en la Tienda" },
  { id: "pro", name: "Pro", month: 149000, animals: null, farms: 3, storeDiscount: 10, aiQuota: null, consults: 2, desc: "Animales ilimitados · GPS, mapa y geocerca · equipo con roles · 10 % en la Tienda" },
  { id: "gremio", name: "Gremio / Multi-finca", month: 299000, from: true, animals: null, farms: null, storeDiscount: 15, aiQuota: null, consults: null, desc: "Fincas ilimitadas y métricas agregadas · acompañamiento del gremio · 15 % en la Tienda" },
];

export const PLANS: Record<PlanId, Plan> = Object.fromEntries(PLAN_LIST.map((p) => [p.id, p])) as Record<PlanId, Plan>;

/** The plan to move up to when a limit is reached. */
export const NEXT_PLAN: Record<PlanId, PlanId | undefined> = { gratis: "esencial", esencial: "pro", pro: "gremio", gremio: undefined };

/** Days of the next plan given for free when the Gratis plan runs out of animals. */
export const TRIAL_DAYS = 30;

/** Smallest plan whose limits fit this many animals and farms. */
export function planFor(animals: number, farms: number): PlanId {
  return PLAN_LIST.find((p) => (p.animals === null || animals <= p.animals) && (p.farms === null || farms <= p.farms))?.id ?? "gremio";
}
