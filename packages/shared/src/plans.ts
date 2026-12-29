/**
 * TrazAgro plans: price, limits and Tienda discount. One source for Suscripción, the limit checks and the Tienda.
 * Pricing decided on 8 dic 2026 (tabla intermedia). The GPS service is not part of any plan: it is sold apart,
 * per collar and per month (GPS_MONTHLY), in the Tienda or directly by an advisor.
 * `animals` / `farms` = null means unlimited. The farm used for testing (demo) never counts.
 */
import type { Reminder } from "./reminders";
import { addDays, daysBetween } from "./rules";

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

// ---------------------------------------------------------------- The plan in force

export interface PlanInput { plan: PlanId; until?: string; trial?: { plan: PlanId; until: string } }

const rank = (id: PlanId) => PLAN_LIST.findIndex((p) => p.id === id);

/** The paid plan today: past its date it falls back to Gratis. */
const paidPlan = (s: PlanInput, today: string): PlanId => (s.until && s.until < today ? "gratis" : s.plan);

/** The free trial, only while it gives more than the paid plan: whoever pays Pro during an Esencial trial has Pro. */
export function trialInForce(s: PlanInput, today: string): { plan: PlanId; until: string } | undefined {
  return s.trial && s.trial.until >= today && PLANS[s.trial.plan] && rank(s.trial.plan) > rank(paidPlan(s, today)) ? s.trial : undefined;
}

/** The plan whose limits apply today: the bigger of the paid one and the trial. */
export const planInForce = (s: PlanInput, today: string): Plan => PLANS[trialInForce(s, today)?.plan ?? paidPlan(s, today)];

// ---------------------------------------------------------------- Free trial countdown

export interface TrialStatus { plan: PlanId; until: string; /** 0 on the last day. */ daysLeft: number }

/** The free trial still running today (its last day included), with the days left; undefined once it ended. */
export function trialStatus(trial: { plan: PlanId; until: string } | undefined, today: string): TrialStatus | undefined {
  if (!trial || trial.until < today || !PLANS[trial.plan]) return undefined;
  return { plan: trial.plan, until: trial.until, daysLeft: daysBetween(today, trial.until) };
}

/** «Te quedan 12 días de prueba del plan Esencial», «Mañana termina…», «Hoy es el último día…». */
export function trialText(t: TrialStatus): string {
  const name = PLANS[t.plan].name;
  if (t.daysLeft === 0) return `Hoy es el último día de tu prueba del plan ${name}`;
  if (t.daysLeft === 1) return `Mañana termina tu prueba del plan ${name}`;
  return `Te quedan ${t.daysLeft} días de prueba del plan ${name}`;
}

/** Days before the end of the trial when the phone reminds, kindly, at 9 a. m. */
export const TRIAL_REMINDER_DAYS = [7, 3, 1, 0];

/** Phone reminders for the end of the free trial: a week, three days and one day before, and the last day. */
export function trialReminders(trial: { plan: PlanId; until: string } | undefined, nowLocal: string): Reminder[] {
  if (!trial || !PLANS[trial.plan]) return [];
  const name = PLANS[trial.plan].name;
  const body = "Si te sirvió, elige tu plan en Suscripción para seguir sin límite. Tus datos nunca se pierden ni se bloquean.";
  return TRIAL_REMINDER_DAYS.map((d) => ({
    id: `prueba:${d}`, at: `${addDays(trial.until, -d)}T09:00`, body,
    title: d === 0 ? `Hoy termina tu prueba del plan ${name}` : d === 1 ? `Mañana termina tu prueba del plan ${name}` : `Te quedan ${d} días de prueba del plan ${name}`,
  })).filter((r) => r.at > nowLocal);
}

// ---------------------------------------------------------------- Invita a un vecino (referrals)

/** Both win this many free days... */
export const REFERRAL_DAYS = 30;
/** ...once the neighbor really uses the app: this many active animals registered (stops made-up accounts). */
export const REFERRAL_MIN_ANIMALS = 10;
/** A code is entered in the first days of the new account, not by someone who has used the app for months. */
export const REFERRAL_ENTER_DAYS = 30;
/**
 * Free months a person can earn with invitations, ever: one, as the one invited or as the one who invites (whichever
 * comes first). Kept by phone number, so deleting the account or reinstalling doesn't give another.
 */
export const REFERRAL_MAX_MONTHS = 1;

/** Codes: 6 letters and numbers easy to read and dictate (no 0/O, 1/I/L). */
export const REFERRAL_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const normalizeReferralCode = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const isReferralCode = (t: string) => new RegExp(`^[${REFERRAL_ALPHABET}]{6}$`).test(t);

/** What the app shows in «Invita a un vecino». */
export interface ReferralInfo {
  code: string;
  url: string;
  /** People who entered this code, and how many of them already earned the free month for both. */
  invited: number;
  rewarded: number;
  /** Who invited this account (their code), and whether the month was already given. */
  invitedBy?: { code: string; rewarded: boolean };
  /** True while the account is new, has no inviter yet and its phone never used a code. */
  canEnter: boolean;
  /** This phone already earned its free month (one per person). */
  earned: boolean;
  /** Free days earned that wait: the account has a plan with no end date, so there is nothing to extend yet. */
  savedDays?: number;
}

/** The download page with the code, so whoever opens it knows who invited them. */
export const inviteUrl = (appUrl: string, code: string) => `${appUrl}${appUrl.includes("?") ? "&" : "?"}ref=${encodeURIComponent(code)}`;

/** The WhatsApp message to invite a neighbor. */
export function inviteText(code: string, url: string): string {
  return `Te invito a TrazAgro, la app donde llevo vacunas, pesajes, partos y retiros de mi ganado, y funciona sin señal. ` +
    `Descárgala aquí: ${url}\nAl crear tu cuenta pon mi código ${code}: cuando registres ${REFERRAL_MIN_ANIMALS} animales, ganas un mes gratis.`;
}
