import type { AnimalEvent, AnimalSex, Product } from "./domain";

const DAY = 86_400_000;

function ymd(day: string): [number, number, number] {
  const [y = 0, m = 1, d = 1] = day.slice(0, 10).split("-").map(Number);
  return [y, m, d];
}

/** Parse a "YYYY-MM-DD" date as UTC midnight so day math never shifts with the device time zone. */
export function parseDay(day: string): number {
  const [y, m, d] = ymd(day);
  return Date.UTC(y, m - 1, d);
}

export function formatDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(day: string, days: number): string {
  return formatDay(parseDay(day) + days * DAY);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseDay(to) - parseDay(from)) / DAY);
}

export function todayDay(now: Date = new Date()): string {
  return formatDay(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

/** Whole months between two days (birth day counts as a full month boundary). */
export function monthsBetween(from: string, to: string): number {
  const [fy, fm, fd] = ymd(from);
  const [ty, tm, td] = ymd(to);
  let months = (ty - fy) * 12 + (tm - fm);
  if (td < fd) months -= 1;
  return Math.max(0, months);
}

/** "3 a 6 m", "8 m", "15 días". */
export function ageText(birthDate: string, today: string): string {
  const months = monthsBetween(birthDate, today);
  if (months === 0) {
    const days = Math.max(0, daysBetween(birthDate, today));
    return `${days} ${days === 1 ? "día" : "días"}`;
  }
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years === 0) return `${rest} m`;
  return rest === 0 ? `${years} ${years === 1 ? "año" : "años"}` : `${years} a ${rest} m`;
}

export type Category = "ternera" | "novilla" | "vaca" | "ternero" | "novillo" | "toro";

/** Youngest age, in months, at which a female can have calved. */
export const CALVING_MIN_MONTHS = 15;

/** Whether it makes sense to ask if this animal has calved. */
export const canHaveCalved = (sex: AnimalSex, birthDate: string, today: string) => sex === "hembra" && monthsBetween(birthDate, today) >= CALVING_MIN_MONTHS;

/** Herd category from sex, age and births (recorded or from before: see calvingCount). Changes on its own as the animal grows. */
export function categoryOf(sex: AnimalSex, birthDate: string, births: number, today: string): Category {
  const months = monthsBetween(birthDate, today);
  if (sex === "hembra") {
    if (months < 12) return "ternera";
    return births > 0 ? "vaca" : "novilla";
  }
  if (months < 12) return "ternero";
  return months < 24 ? "novillo" : "toro";
}

export interface Withdrawal {
  /** Last day milk can't be sold; undefined when there is no active or past withdrawal. */
  milkUntil?: string;
  meatUntil?: string;
}

const APPLIED: ReadonlyArray<AnimalEvent["type"]> = ["vacuna", "tratamiento", "desparasitacion"];

export interface AppliedProduct { name: string; withdrawalMilkDays: number; withdrawalMeatDays: number }

/**
 * The product an event used, as it was when applied (kept in the event). Events from before that was kept take it from
 * the inventory. Undefined when nothing was applied or the product is unknown.
 */
export function appliedProduct(e: AnimalEvent, products: readonly Product[] | ReadonlyMap<string, Product>): AppliedProduct | undefined {
  if (e.productName !== undefined) return { name: e.productName, withdrawalMilkDays: e.withdrawalMilkDays ?? 0, withdrawalMeatDays: e.withdrawalMeatDays ?? 0 };
  if (!e.productId) return undefined;
  return "get" in products ? products.get(e.productId) : products.find((p) => p.id === e.productId);
}

/** Can this animal's milk not be sold on `day`? (Some product applied on or before that day still has milk withdrawal.) */
export function milkHeldOn(events: AnimalEvent[], products: Product[], day: string): string | undefined {
  let until: string | undefined;
  for (const e of events) {
    if (!APPLIED.includes(e.type) || e.date > day) continue;
    const days = appliedProduct(e, products)?.withdrawalMilkDays ?? 0;
    const end = days > 0 ? addDays(e.date, days) : undefined;
    if (end && end >= day && (!until || end > until)) until = end;
  }
  return until;
}

/** Latest withdrawal end dates produced by every product applied to the animal. */
export function withdrawalFor(events: AnimalEvent[], products: Product[]): Withdrawal {
  const byId = new Map(products.map((p) => [p.id, p]));
  const out: Withdrawal = {};
  for (const e of events) {
    if (!APPLIED.includes(e.type)) continue;
    const p = appliedProduct(e, byId);
    if (!p) continue;
    if (p.withdrawalMilkDays > 0) {
      const until = addDays(e.date, p.withdrawalMilkDays);
      if (!out.milkUntil || until > out.milkUntil) out.milkUntil = until;
    }
    if (p.withdrawalMeatDays > 0) {
      const until = addDays(e.date, p.withdrawalMeatDays);
      if (!out.meatUntil || until > out.meatUntil) out.meatUntil = until;
    }
  }
  return out;
}

/** Withdrawal that a single application of `product` on `date` would create (shown before saving). */
export function withdrawalPreview(date: string, product: Pick<Product, "withdrawalMilkDays" | "withdrawalMeatDays">): Withdrawal {
  return {
    milkUntil: product.withdrawalMilkDays > 0 ? addDays(date, product.withdrawalMilkDays) : undefined,
    meatUntil: product.withdrawalMeatDays > 0 ? addDays(date, product.withdrawalMeatDays) : undefined,
  };
}

/** Numeric amount in a dose like "20 ml", "2,5 ml" or "1 dosis"; undefined when there is none. */
export function doseAmount(dose: string): number | undefined {
  const m = dose.replace(",", ".").match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : undefined;
}

/** Measure units that can be converted between each other: [family, factor to the family's base]. */
const MEASURE: [RegExp, "vol" | "mass", number][] = [
  [/^(ml|cc|mililitros?|cm3)$/, "vol", 1],
  [/^(l|lt|lts|litros?)$/, "vol", 1000],
  [/^(g|gr|grs|gramos?)$/, "mass", 1],
  [/^(kg|kgs|kilos?|kilogramos?)$/, "mass", 1000],
];
const measureOf = (unit: string) => MEASURE.find(([re]) => re.test(unit.trim().toLowerCase().replace(/\.$/, "")));

/**
 * The dose expressed in the product's inventory unit, so the right amount leaves the inventory. "200 ml" of a product
 * kept in litros takes 0,2 l; a dose in ml of a product kept in frascos cannot be converted (a frasco can hold any
 * amount), so it returns a problem instead of taking 200 frascos.
 */
export function doseInUnit(dose: string, productUnit: string): { amount?: number; problem?: string } {
  const m = dose.replace(",", ".").match(/(\d+(?:\.\d+)?)\s*([a-zA-ZáéíóúÁÉÍÓÚ0-9.]*)/);
  if (!m) return {};
  const n = Number(m[1]);
  const written = m[2]!.toLowerCase();
  if (!written) return { amount: n };
  const from = measureOf(written);
  const to = measureOf(productUnit);
  if (from && to) {
    if (from[1] !== to[1]) return { problem: `La dosis está en ${written} y el producto se lleva en ${productUnit}: no se pueden convertir.` };
    return { amount: Math.round(((n * from[2]) / to[2]) * 1000) / 1000 };
  }
  if (from && !to) {
    return { problem: `Este producto se lleva en ${productUnit}, no en ${written}. Escribe la dosis en ${productUnit}, o en Inventario cambia la unidad del producto a ${written} (por ejemplo, 4 frascos de 500 ml = 2000 ml) para descontar exacto.` };
  }
  return { amount: n };
}

export function inWithdrawal(w: Withdrawal, today: string): { milk: boolean; meat: boolean } {
  return { milk: !!w.milkUntil && today <= w.milkUntil, meat: !!w.meatUntil && today <= w.meatUntil };
}

export type ExitPurpose = "venta_cria" | "venta_carne" | "sacrificio";

/**
 * Whether an animal may leave the farm today. Meat-bound exits are blocked during the meat
 * withdrawal; a sale for breeding is allowed but the buyer must be told.
 */
export function exitCheck(w: Withdrawal, today: string, purpose: ExitPurpose): { allowed: boolean; mustWarnBuyer: boolean } {
  const active = inWithdrawal(w, today);
  if (purpose === "venta_cria") return { allowed: true, mustWarnBuyer: active.meat || active.milk };
  return { allowed: !active.meat, mustWarnBuyer: false };
}

export interface WeightSummary {
  lastKg?: number;
  lastDate?: string;
  /** Average daily gain between the last two weighings, in kg/day. */
  dailyGainKg?: number;
}

export function weightSummary(events: AnimalEvent[]): WeightSummary {
  const weights = events
    .filter((e) => e.type === "pesaje" && typeof e.weightKg === "number")
    .sort((a, b) => (a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)));
  const last = weights[weights.length - 1];
  if (!last) return {};
  const prev = weights[weights.length - 2];
  const days = prev ? daysBetween(prev.date, last.date) : 0;
  return {
    lastKg: last.weightKg,
    lastDate: last.date,
    dailyGainKg: prev && days > 0 ? Math.round(((last.weightKg! - prev.weightKg!) / days) * 100) / 100 : undefined,
  };
}

/** How an animal is called on screen: its name, else its ear tag, else "Sin arete". */
export function animalLabel(a: { name?: string; tagVisual?: string }): string {
  return a.name || (a.tagVisual ? `#${a.tagVisual}` : "Sin arete");
}

/** "24 oct", "3 ene 2025" (year only when it differs from the reference year). */
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export function shortDate(day: string, today?: string): string {
  const [y, m, d] = ymd(day);
  const base = `${d} ${MONTHS[m - 1]}`;
  return today && today.slice(0, 4) === day.slice(0, 4) ? base : `${base} ${y}`;
}

/**
 * Colombian mobile number in E.164 ("+573154440099"), or undefined when it isn't one.
 * Accepts spaces, dashes and an optional +57 / 57 prefix.
 */
export function normalizePhone(input: string): string | undefined {
  let digits = input.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("57")) digits = digits.slice(2);
  return /^3\d{9}$/.test(digits) ? `+57${digits}` : undefined;
}

/** "1 animal", "3 animales", "1 finca". */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Number with a decimal comma and at most `decimals` places: 300.5 → "300,5", 412 → "412". */
export function num(n: number, decimals = 1): string {
  const f = 10 ** decimals;
  return String(Math.round(n * f) / f).replace(".", ",");
}

/** "$1.250.000" — Colombian peso, no decimals. */
export function money(amount: number): string {
  const sign = amount < 0 ? "−" : "";
  return `${sign}$${Math.round(Math.abs(amount)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

/**
 * Weight estimated with a measuring tape, for farms without a scale.
 * - With heart girth only (perímetro torácico, cm): kg ≈ 0,0000851 × PT³, a girth-only fit for adult cattle.
 * - With body length too (cm, point of shoulder to pin bone): Schaeffer, kg = PT² × largo / 10.838.
 * It is an estimate (±10 %); outside 60-260 cm of girth it returns undefined.
 */
export function weightFromTape(girthCm: number, lengthCm?: number): number | undefined {
  if (!(girthCm >= 60 && girthCm <= 260)) return undefined;
  const kg = lengthCm && lengthCm >= 50 && lengthCm <= 250 ? (girthCm * girthCm * lengthCm) / 10838 : 0.0000851 * girthCm ** 3;
  return Math.round(kg);
}

/** Containers a product can come in (Inventario «Contenido por envase»). */
export const PACKS = ["frasco", "bulto", "caja", "sobre", "tarro", "galón"] as const;

/** «frasco» → «frascos», «galón» → «galones». */
export function packPlural(name: string, n: number): string {
  if (n === 1) return name;
  if (name === "galón") return "galones";
  return /[aeiou]$/i.test(name) ? `${name}s` : `${name}es`;
}

/**
 * Stock in containers, in words: 1.250 ml in frascos of 500 → «2 frascos y medio», 1.400 → «2,8 frascos»,
 * 1.000 → «2 frascos». Undefined without a container size.
 */
export function inPacks(stock: number, packSize?: number, packName = "frasco"): string | undefined {
  if (!packSize || packSize <= 0 || stock <= 0) return undefined;
  const n = stock / packSize;
  const whole = Math.floor(n + 1e-9);
  const rest = n - whole;
  if (rest < 0.005) return `${whole} ${packPlural(packName, whole)}`;
  if (Math.abs(rest - 0.5) < 0.005) return whole ? `${whole} ${packPlural(packName, whole)} y medio` : `medio ${packName}`;
  const tenths = Math.round(n * 10) / 10;
  return `${String(tenths).replace(".", ",")} ${packPlural(packName, tenths === 1 ? 1 : 2)}`;
}

const isDosisUnit = (u: string) => /^dosis$/i.test(u.trim());
const isMlUnit = (u: string) => /^(ml|cc)$/i.test(u.trim());

/**
 * Units a dose can be written in for a product: always its own unit and, when the product says how many ml one dose
 * is, the other one too (ml ↔ dosis).
 */
export function doseUnits(unit: string, mlPerDose?: number): string[] {
  const u = unit.trim();
  if (mlPerDose && mlPerDose > 0) {
    if (isDosisUnit(u)) return [u, "ml"];
    if (isMlUnit(u)) return [u, "dosis"];
  }
  return [u];
}

/** A dose written in `written` (one of `doseUnits`) as an amount in the product's own unit, rounded to 0,01. */
export function doseToStock(value: number, written: string, unit: string, mlPerDose?: number): number | undefined {
  if (!(value > 0)) return undefined;
  const round = (n: number) => Math.round(n * 100) / 100;
  if (written.trim().toLowerCase() === unit.trim().toLowerCase()) return value;
  if (!mlPerDose || mlPerDose <= 0) return undefined;
  if (isDosisUnit(unit) && isMlUnit(written)) return round(value / mlPerDose);
  if (isMlUnit(unit) && isDosisUnit(written)) return round(value * mlPerDose);
  return undefined;
}
