import { isSold, type AnimalEvent, type Farm, type MilkRecord, type Movement, type Product } from "./domain";
import { milkHeldOn, money, num, shortDate } from "./rules";
import { newerStamp } from "./sync";

/**
 * Automatic milk income. With the price kept in the farm (`milkPrice`, `milkAutoFrom`), the income of each milking is
 * worked out from the milk records themselves, never added by the phone that wrote them. So it is right whoever
 * wrote the milking (a cowhand doesn't see the money) and it follows every correction or deletion.
 * One income per day and session, with an id made from them: two phones working it out write the same record.
 */
export const milkIncomeId = (farmId: string, date: string, session: MilkRecord["session"]) => `leche-${farmId}-${date}-${session}`;
export const isMilkIncome = (id: string) => id.startsWith("leche-");

/** Milk of a cow still in milk withdrawal that day: it is written down but never sold. */
export function heldMilk(milk: MilkRecord[], events: AnimalEvent[], products: Product[]): MilkRecord[] {
  const byAnimal = new Map<string, AnimalEvent[]>();
  for (const e of events) { const l = byAnimal.get(e.animalId); if (l) l.push(e); else byAnimal.set(e.animalId, [e]); }
  return milk.filter((m) => m.animalId && milkHeldOn(byAnimal.get(m.animalId) ?? [], products, m.date));
}

/**
 * The incomes that must be written so the books match the milk. `incomes`: the automatic ones already saved, deleted
 * ones too. Each income keeps the price it was made with; with the automatic sale off, the ones made are still corrected.
 */
export function milkIncomeChanges(farm: Pick<Farm, "id" | "milkPrice" | "milkAutoFrom">, milk: MilkRecord[], incomes: Movement[], held: MilkRecord[], now: string): Movement[] {
  const auto = farm.milkPrice && farm.milkPrice > 0 ? farm.milkAutoFrom : undefined;
  const byId = new Map(incomes.map((m) => [m.id, m]));
  const out = new Set(held.map((m) => m.id));
  const groups = new Map<string, MilkRecord[]>();
  for (const m of milk) {
    // Milk for the calves or the house is never an income.
    if (m.deleted || !isSold(m)) continue;
    const id = milkIncomeId(farm.id, m.date, m.session);
    const from = byId.get(id)?.milkFrom ?? auto;
    if (!from || m.createdAt < from) continue;
    const g = groups.get(id);
    if (g) g.push(m); else groups.set(id, [m]);
  }
  const changes: Movement[] = [];
  for (const id of new Set([...groups.keys(), ...byId.keys()])) {
    const prev = byId.get(id);
    const list = groups.get(id) ?? [];
    const liters = Math.round(list.filter((m) => !out.has(m.id)).reduce((n, m) => n + m.liters, 0) * 100) / 100;
    const unitPrice = prev?.unitPrice ?? farm.milkPrice ?? 0;
    const date = prev?.date ?? list[0]!.date;
    const amount = Math.round(liters * unitPrice);
    if (!prev && liters === 0) continue;
    if (prev && liters === 0 && prev.deleted) continue;
    if (prev && !prev.deleted && prev.liters === liters && prev.amount === amount) continue;
    changes.push({
      id, farmId: farm.id, kind: "ingreso", category: "Venta de leche", date, liters, unitPrice, amount: liters === 0 ? prev!.amount : amount,
      description: `Leche del ${shortDate(date)}: ${num(liters)} L a ${money(unitPrice)}/L`,
      milkFrom: prev?.milkFrom ?? auto, createdAt: prev?.createdAt ?? now, updatedAt: newerStamp(prev, now), deleted: liters === 0 || undefined,
    });
  }
  return changes;
}

/**
 * Milkings already written that are the same milk as the one about to be saved: same day, same use, and a moment and
 * cows that overlap («todo el día» covers morning and afternoon; the tank total covers every cow).
 */
export function overlappingMilk(milk: MilkRecord[], next: { date: string; session: MilkRecord["session"]; use?: MilkRecord["use"]; animalIds: (string | undefined)[] }): MilkRecord[] {
  const cows = new Set(next.animalIds);
  return milk.filter((m) => !m.deleted && m.date === next.date && (m.use ?? "venta") === (next.use ?? "venta")
    && (m.session === next.session || m.session === "dia" || next.session === "dia")
    && (cows.has(m.animalId) || !m.animalId || cows.has(undefined)));
}
