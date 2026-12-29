import type { SQLiteDatabase } from "expo-sqlite";
import { addDays, appliedProduct, daysBetween, type Animal, type AnimalEvent, type Product } from "@trazagro/shared";
import { api } from "../lib/api";
import { getPref, setPref } from "./core";

// ---------------------------------------------------------------- withdrawal periods (Días de espera)

export interface WaitItem {
  animal: Animal;
  milk: boolean;
  meat: boolean;
  milkUntil?: string;
  meatUntil?: string;
  /** The application that sets the latest end date. */
  product?: string;
  applied: string;
  /** Last restricted day (the later of milk and meat). */
  until: string;
  daysLeft: number;
  /** 0..100: how much of the withdrawal has already passed. */
  pct: number;
  /** Withdrawal days of the product that sets the end date, to explain the count ("+ 28 días de carne"). */
  milkDays?: number;
  meatDays?: number;
}

const APPLIED: readonly AnimalEvent["type"][] = ["vacuna", "tratamiento", "desparasitacion"];

/**
 * Active animals that still can't sell milk or meat, with the product and day that caused it and how far
 * along the waiting period is. Same rule as `withdrawalFor` (latest end date per product), with its source.
 */
export function waitingList(animals: Animal[], events: AnimalEvent[], products: Product[], today: string): WaitItem[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const out: WaitItem[] = [];
  for (const a of animals) {
    if (a.status !== "activo") continue;
    let milkUntil: string | undefined, meatUntil: string | undefined;
    let src: { until: string; applied: string; product: string; milkDays: number; meatDays: number } | undefined;
    for (const e of events) {
      if (e.animalId !== a.id || !APPLIED.includes(e.type) ) continue;
      const p = appliedProduct(e, byId);
      if (!p) continue;
      const m = p.withdrawalMilkDays > 0 ? addDays(e.date, p.withdrawalMilkDays) : undefined;
      const c = p.withdrawalMeatDays > 0 ? addDays(e.date, p.withdrawalMeatDays) : undefined;
      if (m && (!milkUntil || m > milkUntil)) milkUntil = m;
      if (c && (!meatUntil || c > meatUntil)) meatUntil = c;
      const end = [m, c].filter((d): d is string => !!d).sort().pop();
      if (end && (!src || end > src.until)) src = { until: end, applied: e.date, product: p.name, milkDays: p.withdrawalMilkDays, meatDays: p.withdrawalMeatDays };
    }
    const milk = !!milkUntil && today <= milkUntil;
    const meat = !!meatUntil && today <= meatUntil;
    if (!milk && !meat) continue;
    const until = [milk ? milkUntil : undefined, meat ? meatUntil : undefined].filter((d): d is string => !!d).sort().pop()!;
    const applied = src?.applied ?? today;
    const total = Math.max(1, daysBetween(applied, until));
    const pct = Math.min(100, Math.max(4, Math.round((daysBetween(applied, today) / total) * 100)));
    out.push({
      animal: a, milk, meat, milkUntil, meatUntil, product: src?.product, applied, until, daysLeft: daysBetween(today, until), pct,
      milkDays: src?.milkDays || undefined, meatDays: src?.meatDays || undefined,
    });
  }
  return out.sort((x, y) => x.until.localeCompare(y.until));
}

// ---------------------------------------------------------------- alerts read

const readKey = (farmId: string) => `alertas_leidas:${farmId}`;

/** Ids of the alerts the person already marked as read, here or on their other phones. */
export async function readAlertIds(db: SQLiteDatabase, farmId: string): Promise<Set<string>> {
  try {
    return new Set(JSON.parse((await getPref(db, readKey(farmId))) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

/** Marks these alerts as read (an alert that comes back with the same id stays read). */
export async function markAlertsRead(db: SQLiteDatabase, farmId: string, ids: string[]): Promise<void> {
  const cur = await readAlertIds(db, farmId);
  for (const id of ids) cur.add(id);
  await setPref(db, readKey(farmId), JSON.stringify([...cur].slice(-500)));
}

/** Joins what this phone has read with the person's other phones. Runs with every sync. */
export async function syncReads(db: SQLiteDatabase, token: string): Promise<void> {
  const farms = await db.getAllAsync<{ id: string }>("SELECT id FROM farms WHERE is_demo = 0");
  if (!farms.length) return;
  const mine: Record<string, string[]> = {};
  for (const { id } of farms) mine[id] = [...(await readAlertIds(db, id))].slice(-500);
  const all = await api.reads(token, mine);
  // Read here while the answer was coming: kept too.
  for (const [farmId, ids] of Object.entries(all.farms)) await markAlertsRead(db, farmId, ids);
}
