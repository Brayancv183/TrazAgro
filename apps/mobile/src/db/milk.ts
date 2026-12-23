/** Milk records. Re-exported by ./repo. */
import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import { canSeeMoney, heldMilk, milkIncomeChanges, newerStamp, overlappingMilk, type MilkRecord, type MilkUse, type Role } from "@trazagro/shared";
import { type Row, getPref, outbox, toMilk, toMovement } from "./core";
import { getFarm } from "./farms";
import { listFarmEvents } from "./herd";
import { putMovement } from "./money";
import { listProducts } from "./stock";

/** Milkings from a date on, newest first. Deleted ones are left out. */
export async function listMilk(db: SQLiteDatabase, farmId: string, from = "0000"): Promise<MilkRecord[]> {
  const rows = await db.getAllAsync<Row>("SELECT * FROM milk WHERE farm_id = ? AND date >= ? AND deleted = 0 ORDER BY date DESC, created_at DESC", farmId, from);
  return rows.map(toMilk);
}

/** Corrects the liters of one milking (it syncs as a newer copy of the same record). */
export async function updateMilk(db: SQLiteDatabase, m: MilkRecord, liters: number): Promise<void> {
  const updated: MilkRecord = { ...m, liters, updatedAt: newerStamp(m) };
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE milk SET liters = ?, updated_at = ? WHERE id = ?", liters, updated.updatedAt!, m.id);
    await outbox(db, m.farmId, "milk", m.id, "update", updated);
  });
  await syncMilkIncome(db, m.farmId);
}

/** Deletes a milking that was written by mistake. It stays as a tombstone so the deletion reaches the other phones. */
export async function deleteMilk(db: SQLiteDatabase, m: MilkRecord): Promise<void> {
  const gone: MilkRecord = { ...m, deleted: true, updatedAt: newerStamp(m) };
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE milk SET deleted = 1, updated_at = ? WHERE id = ?", gone.updatedAt!, m.id);
    await outbox(db, m.farmId, "milk", m.id, "update", gone);
  });
  await syncMilkIncome(db, m.farmId);
}

/** Saves one milking: liters per cow (blank cows are skipped) or a single tank total without animal. */
export async function recordMilk(db: SQLiteDatabase, farmId: string, date: string, session: MilkRecord["session"], entries: { animalId?: string; liters: number }[],
  { use, replace = false }: { use?: MilkUse; /** The milkings already written for that moment were wrong: these take their place. */ replace?: boolean } = {}): Promise<number> {
  const now = new Date().toISOString();
  const valid = entries.filter((e) => e.liters > 0);
  const wrong = replace ? overlappingMilk(await listMilk(db, farmId, date), { date, session, use, animalIds: valid.map((e) => e.animalId) }) : [];
  await db.withTransactionAsync(async () => {
    for (const old of wrong) {
      const gone: MilkRecord = { ...old, deleted: true, updatedAt: newerStamp(old) };
      await db.runAsync("UPDATE milk SET deleted = 1, updated_at = ? WHERE id = ?", gone.updatedAt!, old.id);
      await outbox(db, farmId, "milk", old.id, "update", gone);
    }
    for (const e of valid) {
      const m: MilkRecord = { id: randomUUID(), farmId, date, session, animalId: e.animalId, liters: e.liters, use, createdAt: now };
      await db.runAsync("INSERT INTO milk (id,farm_id,date,session,animal_id,liters,use,created_at) VALUES (?,?,?,?,?,?,?,?)", m.id, farmId, date, session, m.animalId ?? null, m.liters, use ?? null, now);
      await outbox(db, farmId, "milk", m.id, "insert", m);
    }
  });
  await syncMilkIncome(db, farmId);
  return valid.length;
}

/**
 * Makes the automatic milk income match the milkings of the farm (milkIncome.ts). Runs after every change on this phone
 * and after every sync, so the milk a cowhand wrote on theirs adds up here. Only on phones that see the farm's money.
 * Returns how many incomes it wrote.
 */
export async function syncMilkIncome(db: SQLiteDatabase, farmId: string): Promise<number> {
  const role = (await getPref(db, `role:${farmId}`)) as Role | undefined;
  if (role && !canSeeMoney(role)) return 0;
  const farm = await getFarm(db, farmId);
  if (!farm) return 0;
  const incomes = (await db.getAllAsync<Row>("SELECT * FROM movements WHERE farm_id = ? AND milk_from IS NOT NULL", farmId)).map(toMovement);
  if (!farm.milkAutoFrom && !incomes.length) return 0;
  const from = [farm.milkAutoFrom, ...incomes.map((m) => m.milkFrom)].filter((d): d is string => !!d).sort()[0]!;
  const milk = (await db.getAllAsync<Row>("SELECT * FROM milk WHERE farm_id = ? AND deleted = 0 AND created_at >= ?", farmId, from)).map(toMilk);
  const held = heldMilk(milk, await listFarmEvents(db, farmId), await listProducts(db, farmId));
  const changes = milkIncomeChanges(farm, milk, incomes, held, new Date().toISOString());
  const known = new Set(incomes.map((m) => m.id));
  if (changes.length) await db.withTransactionAsync(async () => { for (const m of changes) await putMovement(db, m, known.has(m.id) ? "update" : "insert"); });
  return changes.length;
}
