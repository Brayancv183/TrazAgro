import type { Animal, AnimalEvent, MilkRecord, Movement, Product } from "./domain";
import { addDays, appliedProduct, categoryOf, daysBetween, monthsBetween, num, weightSummary, withdrawalFor, type Category } from "./rules";
import { WEIGH_EVERY_DAYS } from "./farm";
import { isBrucelosis } from "./cycles";

// ---------------------------------------------------------------- reproduction

/** Average bovine gestation used for the expected calving date. */
export const GESTATION_DAYS = 283;
/** A pregnancy check makes sense from this many days after service. */
export const CHECK_AFTER_DAYS = 45;
/** Dry the cow this many days before the expected calving. */
export const DRY_OFF_DAYS = 60;
/** After calving the cow counts as "recién parida" this long; then she is open (vacía) until served. */
export const FRESH_DAYS = 60;

export type ReproState = "vacia" | "servida" | "prenada" | "parida";

export interface ReproStatus {
  state: ReproState;
  lastCalving?: string;
  lastService?: string;
  /** The last pregnancy was lost on this day (after the last calving). */
  lastAbortion?: string;
  /** For "servida": when to check pregnancy. */
  checkOn?: string;
  /** For "prenada": expected calving and dry-off dates. */
  expectedCalving?: string;
  dryOffOn?: string;
  dried?: boolean;
  /** Days since the last calving without a confirmed pregnancy (días abiertos). */
  openDays?: number;
  /** For "prenada": days past the expected calving with nothing written. */
  lateDays?: number;
}

const byDate = (a: AnimalEvent, b: AnimalEvent) => (a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date));

/** Where a female stands in her reproductive cycle, from her own events. */
export function reproStatus(events: AnimalEvent[], today: string): ReproStatus {
  const ev = events.filter((e) => ["parto", "servicio", "diagnostico", "secado", "aborto"].includes(e.type)).sort(byDate);
  const lastCalving = [...ev].reverse().find((e) => e.type === "parto")?.date;
  const after = ev.filter((e) => !lastCalving || e.date >= lastCalving);
  const service = [...after].reverse().find((e) => e.type === "servicio");
  const openDays = lastCalving ? daysBetween(lastCalving, today) : undefined;
  const lastAbortion = [...after].reverse().find((e) => e.type === "aborto")?.date;
  if (!service || service.date < (lastCalving ?? "")) {
    return { state: lastCalving && openDays! <= FRESH_DAYS ? "parida" : "vacia", lastCalving, lastAbortion, openDays };
  }
  // The pregnancy was lost: she is open again until the next service.
  if (after.some((e, i) => e.type === "aborto" && i > after.indexOf(service))) return { state: "vacia", lastCalving, lastService: service.date, lastAbortion, openDays };
  const check = [...after].reverse().find((e) => e.type === "diagnostico" && e.date >= service.date);
  if (!check) return { state: "servida", lastCalving, lastService: service.date, checkOn: addDays(service.date, CHECK_AFTER_DAYS), openDays };
  if (check.notes !== "preñada") return { state: "vacia", lastCalving, lastService: service.date, openDays };
  const expectedCalving = addDays(service.date, GESTATION_DAYS);
  return {
    lateDays: expectedCalving < today ? daysBetween(expectedCalving, today) : undefined,
    state: "prenada", lastCalving, lastService: service.date, expectedCalving,
    dryOffOn: addDays(expectedCalving, -DRY_OFF_DAYS), dried: after.some((e) => e.type === "secado" && e.date >= service.date),
  };
}

export const REPRO_LABEL: Record<ReproState, string> = { vacia: "Vacía", servida: "Servida", prenada: "Preñada", parida: "Recién parida" };

// ---------------------------------------------------------------- agenda

export interface AgendaItem {
  id: string;
  date: string;
  title: string;
  detail: string;
  animalId?: string;
  productId?: string;
  kind: "reproduccion" | "salud" | "pesaje" | "inventario";
}

/** Revaccinate when the last vaccine is older than this. */
export const REVACCINATE_DAYS = 180;

/** Everything due between `today - 30` and `today + days`, oldest first (overdue items lead). A late calving never expires. */
export function agenda(animals: Animal[], events: AnimalEvent[], products: Product[], today: string, days = 30): AgendaItem[] {
  const until = addDays(today, days);
  const from = addDays(today, -30);
  const out: AgendaItem[] = [];
  const add = (item: AgendaItem) => { if (item.date >= from && item.date <= until) out.push(item); };
  const byProduct = new Map(products.map((p) => [p.id, p]));
  const byAnimal = new Map<string, AnimalEvent[]>();
  for (const e of events) byAnimal.set(e.animalId, [...(byAnimal.get(e.animalId) ?? []), e]);

  for (const a of animals) {
    if (a.status !== "activo") continue;
    const ev = byAnimal.get(a.id) ?? [];
    const label = a.name ? `${a.name} #${a.tagVisual ?? ""}`.trim() : `#${a.tagVisual ?? "sin arete"}`;
    if (a.sex === "hembra" && monthsBetween(a.birthDate, today) >= 15) {
      const r = reproStatus(ev, today);
      if (r.state === "servida") add({ id: `diag:${a.id}`, date: r.checkOn!, title: `Palpar a ${label}`, detail: "Confirmar si quedó preñada", animalId: a.id, kind: "reproduccion" });
      if (r.state === "prenada") {
        // A late calving stays until someone writes what happened: the birth, the abortion or that she wasn't pregnant.
        const calving: AgendaItem = r.lateDays
          ? { id: `parto:${a.id}`, date: r.expectedCalving!, title: `Parto atrasado de ${label}`, detail: "Anota el parto, el aborto o que no estaba preñada", animalId: a.id, kind: "reproduccion" }
          : { id: `parto:${a.id}`, date: r.expectedCalving!, title: `Parto esperado de ${label}`, detail: "Tener lista la maternidad", animalId: a.id, kind: "reproduccion" };
        if (r.lateDays) out.push(calving); else add(calving);
        if (!r.dried) add({ id: `secado:${a.id}`, date: r.dryOffOn!, title: `Secar a ${label}`, detail: "60 días antes del parto", animalId: a.id, kind: "reproduccion" });
      }
    }
    // Brucelosis goes once in life: it never asks for a second dose, nor hides when another vaccine is due.
    const lastVaccine = ev.filter((e) => e.type === "vacuna" && !isBrucelosis(appliedProduct(e, byProduct)?.name ?? "")).map((e) => e.date).sort().pop();
    if (lastVaccine) add({ id: `vacuna:${a.id}`, date: addDays(lastVaccine, REVACCINATE_DAYS), title: `Revacunar a ${label}`, detail: "Han pasado 6 meses de la última vacuna", animalId: a.id, kind: "salud" });
    const w = weightSummary(ev);
    if (w.lastDate) add({ id: `peso:${a.id}`, date: addDays(w.lastDate, WEIGH_EVERY_DAYS), title: `Pesar a ${label}`, detail: "Para seguir su ganancia de peso", animalId: a.id, kind: "pesaje" });
    const wd = withdrawalFor(ev, products);
    const end = [wd.milkUntil, wd.meatUntil].filter((d): d is string => !!d && d >= today).sort().pop();
    if (end) add({ id: `retiro:${a.id}`, date: end, title: `Termina el retiro de ${label}`, detail: "Desde ese día puede venderse su leche y su carne", animalId: a.id, kind: "salud" });
  }
  for (const p of products) {
    if (p.expiresOn) add({ id: `vence:${p.id}`, date: p.expiresOn, title: `Vence ${p.name}`, detail: `Quedan ${num(p.stock)} ${p.unit}`, productId: p.id, kind: "inventario" });
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || x.title.localeCompare(y.title));
}

// ---------------------------------------------------------------- milk

export interface MilkDay {
  date: string;
  liters: number;
}

/** Liters per day: per-cow records are added up; a tank record for a day replaces nothing, it adds. */
export function milkByDay(records: MilkRecord[], from: string, to: string): MilkDay[] {
  const map = new Map<string, number>();
  for (let d = from; d <= to; d = addDays(d, 1)) map.set(d, 0);
  for (const r of records) if (map.has(r.date)) map.set(r.date, map.get(r.date)! + r.liters);
  return [...map].map(([date, liters]) => ({ date, liters: Math.round(liters * 10) / 10 }));
}

// ---------------------------------------------------------------- metrics

export interface HerdMetrics {
  active: number;
  byCategory: Partial<Record<Category, number>>;
  births: number;
  deaths: number;
  /** Births per 100 breeding females in the period. */
  birthRate?: number;
  /** Deaths per 100 animals in the period. */
  mortality?: number;
  /** Average daily gain over animals with two weighings, kg/day. */
  avgDailyGain?: number;
  /** Average days between consecutive calvings. */
  calvingInterval?: number;
  income: number;
  expenses: number;
  /** Net result per active animal per month in the period. */
  netPerAnimalMonth?: number;
  milkLiters: number;
}

/** Two calvings closer than this are the same one: twins, written as one "parto" each. */
const SAME_CALVING_DAYS = 30;

/** The days an animal gave birth, oldest first. Twins (one "parto" per calf) are one calving. */
export function calvingDates(events: AnimalEvent[]): string[] {
  const out: string[] = [];
  for (const d of events.filter((e) => e.type === "parto").map((e) => e.date).sort()) {
    if (!out.length || daysBetween(out[out.length - 1]!, d) > SAME_CALVING_DAYS) out.push(d);
  }
  return out;
}

/** How many times she has calved: the births recorded here plus the ones from before she was registered. */
export const calvingCount = (a: Animal, events: AnimalEvent[]): number => calvingDates(events).length + (a.priorCalvings ?? 0);

/** The bull or straw of the service that led to a birth on `birth`: what the new calf's «padre» starts with. */
export function sireOf(events: AnimalEvent[], birth: string): { sireId?: string; note?: string } | undefined {
  const service = events.filter((e) => e.type === "servicio" && e.date <= birth && daysBetween(e.date, birth) >= 240 && daysBetween(e.date, birth) <= 320).sort(byDate).pop();
  if (!service) return undefined;
  const note = (service.notes ?? "").replace(/^(monta|ia): /, "").trim();
  return service.sireId || note ? { sireId: service.sireId, note: note || undefined } : undefined;
}

/** Months the farm's books cover, at least 1: what a monthly average over «todo» is divided by. */
export function monthsOfRecords(movements: Movement[], today: string): number {
  const first = movements.map((m) => m.date).filter((d) => d <= today).sort()[0];
  return first ? Math.max(1, Math.round((daysBetween(first, today) / 30.4) * 10) / 10) : 1;
}

/** Herd indicators for the last `months` months. `averageOver`: months the monthly average is divided by, when fewer. */
export function herdMetrics(animals: Animal[], events: AnimalEvent[], movements: Movement[], milk: MilkRecord[], today: string, months = 12, averageOver = months): HerdMetrics {
  const from = addDays(today, -Math.round(months * 30.4));
  const inPeriod = (d: string) => d >= from && d <= today;
  const byAnimal = new Map<string, AnimalEvent[]>();
  for (const e of events) byAnimal.set(e.animalId, [...(byAnimal.get(e.animalId) ?? []), e]);

  const active = animals.filter((a) => a.status === "activo");
  const byCategory: Partial<Record<Category, number>> = {};
  for (const a of active) {
    const c = categoryOf(a.sex, a.birthDate, calvingCount(a, byAnimal.get(a.id) ?? []), today);
    byCategory[c] = (byCategory[c] ?? 0) + 1;
  }
  const births = events.filter((e) => e.type === "parto" && inPeriod(e.date)).length;
  const exits = events.filter((e) => e.type === "baja" && inPeriod(e.date));
  const deaths = exits.filter((e) => animals.find((a) => a.id === e.animalId && (a.status === "muerto" || a.status === "perdido"))).length;
  const breeders = animals.filter((a) => a.sex === "hembra" && monthsBetween(a.birthDate, today) >= 24 && (a.status === "activo" || exits.some((e) => e.animalId === a.id))).length;

  const gains = active.map((a) => weightSummary(byAnimal.get(a.id) ?? []).dailyGainKg).filter((g): g is number => g !== undefined);
  const intervals: number[] = [];
  for (const ev of byAnimal.values()) {
    const calvings = calvingDates(ev);
    for (let i = 1; i < calvings.length; i++) intervals.push(daysBetween(calvings[i - 1]!, calvings[i]!));
  }
  const income = movements.filter((m) => m.kind === "ingreso" && inPeriod(m.date)).reduce((n, m) => n + m.amount, 0);
  const expenses = movements.filter((m) => m.kind === "gasto" && inPeriod(m.date)).reduce((n, m) => n + m.amount, 0);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);
  const round = (x: number | undefined, d = 1) => (x === undefined ? undefined : Math.round(x * 10 ** d) / 10 ** d);

  return {
    active: active.length,
    byCategory,
    births,
    deaths,
    birthRate: breeders ? round((births / breeders) * 100, 0) : undefined,
    mortality: active.length + deaths ? round((deaths / (active.length + deaths)) * 100) : undefined,
    avgDailyGain: round(avg(gains), 2),
    calvingInterval: round(avg(intervals), 0),
    income,
    expenses,
    netPerAnimalMonth: active.length ? Math.round((income - expenses) / active.length / averageOver) : undefined,
    milkLiters: Math.round(milk.filter((r) => inPeriod(r.date)).reduce((n, r) => n + r.liters, 0)),
  };
}
