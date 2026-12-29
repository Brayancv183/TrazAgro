import { symptomLabel, type Animal, type AnimalEvent, type Farm, type Lot, type Movement, type Product, type Symptom } from "./domain";
import { addDays, daysBetween, inWithdrawal, num, plural, shortDate, weightSummary, withdrawalFor } from "./rules";
import { reproStatus } from "./herd";

// ---------------------------------------------------------------- ICA / SINIGAN novelties

export type NoveltyKind = "nacimiento" | "ingreso" | "venta" | "muerte" | "sacrificio" | "traslado";

export interface Novelty {
  kind: NoveltyKind;
  animalId: string;
  date: string;
  reported: boolean;
}

/** Novelties older than this are assumed already handled outside the app. */
export const NOVELTY_WINDOW_DAYS = 90;

const EXIT_KIND: Partial<Record<Animal["status"], NoveltyKind>> = { vendido: "venta", muerto: "muerte", perdido: "muerte", sacrificado: "sacrificio", trasladado: "traslado" };

/**
 * Herd changes the ICA asks producers to register in SINIGAN: births, arrivals and exits.
 * Animals entered together with the farm (its initial inventory) are not arrivals.
 */
export function noveltiesFor(farm: Pick<Farm, "createdAt">, animals: Animal[], events: AnimalEvent[], today: string): Novelty[] {
  const from = addDays(today, -NOVELTY_WINDOW_DAYS);
  const reported = new Set(events.filter((e) => e.type === "reporte_ica").map((e) => `${e.animalId}:${e.notes}`));
  const exitDate = new Map(events.filter((e) => e.type === "baja").map((e) => [e.animalId, e.date]));
  const farmDay = farm.createdAt.slice(0, 10);
  const out: Novelty[] = [];
  const push = (kind: NoveltyKind, a: Animal, date: string) => {
    if (date >= from && date <= today) out.push({ kind, animalId: a.id, date, reported: reported.has(`${a.id}:${kind}`) });
  };
  for (const a of animals) {
    if (a.origin === "nacido") push("nacimiento", a, a.birthDate);
    else if (daysBetween(farmDay, a.createdAt.slice(0, 10)) >= 1) push("ingreso", a, a.createdAt.slice(0, 10));
    const exit = EXIT_KIND[a.status];
    if (exit) push(exit, a, exitDate.get(a.id) ?? a.updatedAt.slice(0, 10));
  }
  return out.sort((x, y) => y.date.localeCompare(x.date));
}

// ---------------------------------------------------------------- Alerts

export type AlertLevel = "alta" | "media" | "info";

export interface Alert {
  id: string;
  level: AlertLevel;
  title: string;
  detail: string;
  animalId?: string;
  productId?: string;
  lotId?: string;
}

const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const LEVEL_ORDER: Record<AlertLevel, number> = { alta: 0, media: 1, info: 2 };
export const EXPIRY_WARN_DAYS = 30;
export const WEIGH_EVERY_DAYS = 60;
/** A calving can come some days after the expected one: warn from here on. */
export const LATE_CALVING_DAYS = 7;

// ---------------------------------------------------------------- Outbreak warning

/** Animals treated for the same reason, in the same lot, within this many days (today included)... */
export const OUTBREAK_DAYS = 7;
/** ...from this many on: a possible outbreak. */
export const OUTBREAK_MIN = 3;

export interface Outbreak { symptom: Symptom; label: string; lotId?: string; lotName?: string; animals: Animal[] }

/**
 * Possible outbreaks inside the farm: OUTBREAK_MIN or more animals of the same lot treated for the same reason in the
 * last OUTBREAK_DAYS days. «Otro» never counts (it says nothing about the sickness). It never names a disease: it only
 * says that several animals are sick with the same thing, so the person isolates them and calls the vet.
 */
export function outbreaks(animals: Animal[], events: AnimalEvent[], lots: Lot[], today: string): Outbreak[] {
  const from = addDays(today, -(OUTBREAK_DAYS - 1));
  const byId = new Map(animals.map((a) => [a.id, a]));
  const groups = new Map<string, { symptom: Symptom; lotId?: string; ids: Set<string> }>();
  for (const e of events) {
    if (e.type !== "tratamiento" || !e.symptom || e.symptom === "otro" || e.date < from || e.date > today) continue;
    const a = byId.get(e.animalId);
    if (!a) continue;
    const key = `${e.symptom}:${a.lotId ?? ""}`;
    const g = groups.get(key) ?? { symptom: e.symptom, lotId: a.lotId, ids: new Set<string>() };
    g.ids.add(a.id);
    groups.set(key, g);
  }
  return [...groups.values()].filter((g) => g.ids.size >= OUTBREAK_MIN).map((g) => ({
    symptom: g.symptom, label: symptomLabel(g.symptom) ?? g.symptom, lotId: g.lotId,
    lotName: lots.find((l) => l.id === g.lotId)?.name, animals: [...g.ids].map((id) => byId.get(id)!),
  }));
}

// ---------------------------------------------------------------- Pasture rotation

export interface Rotation {
  /** "ocupado" while it has cattle, "descanso" once they left. */
  state: "ocupado" | "descanso";
  /** Days with cattle (since the first current animal arrived) or days resting (since the last one left); undefined if unknown. */
  days?: number;
  /** The farmer's limit for that state (maxDays or restDays), when set. */
  limit?: number;
  /** True when the limit was reached: time to move the cattle out, or the pasture is ready again. */
  due: boolean;
}

/**
 * Where a lot stands in its rotation, from the "traslado" events (their notes carry the lot name).
 * Occupied: days since the earliest arrival among the animals now in it. Resting: days since the last animal left.
 */
export function lotRotation(lot: Lot, animals: Animal[], events: AnimalEvent[], today: string): Rotation {
  const moves = new Map<string, AnimalEvent[]>();
  for (const e of events) if (e.type === "traslado") moves.set(e.animalId, [...(moves.get(e.animalId) ?? []), e]);
  for (const list of moves.values()) list.sort((a, b) => (a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)));
  const inLot = animals.filter((a) => a.status === "activo" && a.lotId === lot.id);
  if (inLot.length) {
    const arrivals = inLot
      .map((a) => [...(moves.get(a.id) ?? [])].reverse().find((e) => e.notes === lot.name)?.date)
      .filter((d): d is string => !!d)
      .sort();
    const days = arrivals[0] ? daysBetween(arrivals[0], today) : undefined;
    return { state: "ocupado", days, limit: lot.maxDays, due: !!lot.maxDays && days !== undefined && days >= lot.maxDays };
  }
  let left: string | undefined;
  for (const list of moves.values()) {
    list.forEach((e, i) => {
      if (i > 0 && list[i - 1]!.notes === lot.name && e.notes !== lot.name && (!left || e.date > left)) left = e.date;
    });
  }
  const days = left ? daysBetween(left, today) : undefined;
  return { state: "descanso", days, limit: lot.restDays, due: !!lot.restDays && days !== undefined && days >= lot.restDays };
}

/** Active animals in the lot. */
export const lotLoad = (lot: Pick<Lot, "id">, animals: Animal[]) => animals.filter((a) => a.status === "activo" && a.lotId === lot.id).length;

/** Everything the farmer should look at today, most urgent first. Only active animals count. */
export function farmAlerts(animals: Animal[], events: AnimalEvent[], products: Product[], novelties: Novelty[], today: string, lots: Lot[] = []): Alert[] {
  const active = animals.filter((a) => a.status === "activo");
  const byAnimal = new Map<string, AnimalEvent[]>();
  for (const e of events) byAnimal.set(e.animalId, [...(byAnimal.get(e.animalId) ?? []), e]);
  const label = (a: Animal) => a.name ?? `#${a.tagVisual ?? "sin arete"}`;
  const out: Alert[] = [];

  for (const a of active) {
    const ev = byAnimal.get(a.id) ?? [];
    const w = withdrawalFor(ev, products);
    const on = inWithdrawal(w, today);
    if (on.meat || on.milk) {
      out.push({
        id: `retiro:${a.id}`, level: "alta", animalId: a.id, title: `${label(a)} en días de retiro`,
        detail: capitalize([on.milk && `leche hasta el ${shortDate(w.milkUntil!, today)}`, on.meat && `carne hasta el ${shortDate(w.meatUntil!, today)}`].filter(Boolean).join(" · ")),
      });
    }
    if (a.sex === "hembra") {
      const r = reproStatus(ev, today);
      if (r.lateDays && r.lateDays > LATE_CALVING_DAYS) {
        out.push({ id: `parto:${a.id}`, level: r.lateDays > 14 ? "alta" : "media", animalId: a.id, title: `Parto atrasado: ${label(a)}`,
          detail: `Se esperaba el ${shortDate(r.expectedCalving!, today)}, hace ${r.lateDays} días. Anota el parto, el aborto o que no estaba preñada; si no ha parido, llama al veterinario.` });
      }
    }
    if (!a.tagVisual) out.push({ id: `arete:${a.id}`, level: "media", animalId: a.id, title: `${label(a)} no tiene arete`, detail: "El ICA exige arete visual y RFID." });
    const lastWeigh = weightSummary(ev).lastDate;
    if (lastWeigh && daysBetween(lastWeigh, today) > WEIGH_EVERY_DAYS) {
      out.push({ id: `pesaje:${a.id}`, level: "info", animalId: a.id, title: `Pesar a ${label(a)}`, detail: `Último pesaje hace ${daysBetween(lastWeigh, today)} días.` });
    }
  }

  const byTag = new Map<string, Animal[]>();
  for (const a of active) for (const code of [a.tagVisual, a.rfid?.replace(/\s/g, "")]) {
    if (code) byTag.set(code, [...(byTag.get(code) ?? []), a]);
  }
  for (const [code, list] of byTag) {
    const unique = [...new Set(list)];
    if (unique.length > 1) {
      out.push({ id: `duplicado:${code}`, level: "alta", animalId: unique[0]!.id, title: `Arete ${code} repetido`,
        detail: `Lo tienen ${unique.map(label).join(" y ")}. Corrige el número en una de las fichas.` });
    }
  }

  for (const p of products) {
    if (p.expiresOn) {
      const left = daysBetween(today, p.expiresOn);
      if (left < 0) out.push({ id: `vence:${p.id}`, level: "alta", productId: p.id, title: `${p.name} está vencido`, detail: "No lo apliques; sácalo del inventario." });
      else if (left <= EXPIRY_WARN_DAYS) out.push({ id: `vence:${p.id}`, level: "media", productId: p.id, title: `${p.name} vence en ${left} días`, detail: `Quedan ${num(p.stock)} ${p.unit}.` });
    }
    if (p.kind !== "herramienta" && p.stock <= 0) out.push({ id: `stock:${p.id}`, level: "media", productId: p.id, title: `Se acabó ${p.name}`, detail: "Pídelo antes de la próxima aplicación." });
    else if (p.minStock && p.stock <= p.minStock) {
      out.push({ id: `minimo:${p.id}`, level: "media", productId: p.id, title: `Quedan pocas: ${p.name}`, detail: `Quedan ${num(p.stock)} ${p.unit} (tu mínimo es ${num(p.minStock)}). Pídelo a tiempo.` });
    }
  }

  for (const lot of lots) {
    const n = lotLoad(lot, animals);
    if (lot.capacity && n > lot.capacity) {
      out.push({ id: `cupo:${lot.id}`, level: "media", lotId: lot.id, title: `${lot.name} está sobrecargado`, detail: `Tiene ${n} animales y le caben ${lot.capacity}. Pasa ${n - lot.capacity} a otro lote para cuidar el pasto.` });
    }
    const r = lotRotation(lot, animals, events, today);
    if (!r.due) continue;
    out.push(r.state === "ocupado"
      ? { id: `rotar:${lot.id}`, level: "media", lotId: lot.id, title: `Toca rotar: ${lot.name}`, detail: `Lleva ${r.days} días con ganado (pediste aviso a los ${r.limit}). Pásalo a un potrero descansado.` }
      : { id: `listo:${lot.id}`, level: "info", lotId: lot.id, title: `${lot.name} ya descansó`, detail: `${r.days} días sin ganado: está listo para volver a usarse.` });
  }

  for (const b of outbreaks(animals, events, lots, today)) {
    const who = b.animals.slice(0, 3).map(label).join(", ") + (b.animals.length > 3 ? ` y ${b.animals.length - 3} más` : "");
    out.push({
      id: `brote:${b.symptom}:${b.lotId ?? "sin-lote"}`, level: "alta",
      title: `Posible brote: ${b.label.toLowerCase()}${b.lotName ? ` en ${b.lotName}` : ""}`,
      detail: `${b.animals.length} animales tratados por lo mismo en ${OUTBREAK_DAYS} días (${who}). Separa a los enfermos y llama al veterinario.`,
    });
  }

  const pending = novelties.filter((n) => !n.reported);
  if (pending.length) {
    out.push({ id: "ica", level: "media", title: `${plural(pending.length, "novedad", "novedades")} por reportar al ICA`, detail: "Nacimientos, ingresos o salidas de los últimos 90 días." });
  }

  return out.sort((x, y) => LEVEL_ORDER[x.level] - LEVEL_ORDER[y.level]);
}

// ---------------------------------------------------------------- Costs

export interface CategoryTotal {
  category: string;
  kind: Movement["kind"];
  amount: number;
}

export interface MonthSummary {
  income: number;
  expense: number;
  profit: number;
  byCategory: CategoryTotal[];
  movements: Movement[];
}

/** Income, expenses and profit of one month ("YYYY-MM"), with categories from largest to smallest. */
export function monthSummary(movements: Movement[], month: string): MonthSummary {
  const inMonth = movements.filter((m) => m.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date));
  const totals = new Map<string, CategoryTotal>();
  let income = 0, expense = 0;
  for (const m of inMonth) {
    if (m.kind === "ingreso") income += m.amount; else expense += m.amount;
    const key = `${m.kind}:${m.category}`;
    const t = totals.get(key) ?? { category: m.category, kind: m.kind, amount: 0 };
    t.amount += m.amount;
    totals.set(key, t);
  }
  return { income, expense, profit: income - expense, byCategory: [...totals.values()].sort((a, b) => b.amount - a.amount), movements: inMonth };
}

/** "2026-10" → "2026-09" / "2026-11". */
export function shiftMonth(month: string, delta: number): string {
  const [y = 0, m = 1] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

const MONTH_NAMES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function monthName(month: string): string {
  const [y, m = 1] = month.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export const EXPENSE_CATEGORIES = ["Alimentación y sal", "Sanidad", "Mano de obra", "Compra de animales", "Mantenimiento", "Otros"];
export const INCOME_CATEGORIES = ["Venta de leche", "Venta de animales", "Otros ingresos"];
