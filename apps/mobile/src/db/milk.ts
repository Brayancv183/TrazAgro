/** Milk records. Re-exported by ./repo. */
import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import type { MilkRecord } from "@trazagro/shared";
import { type Row, outbox, toMilk } from "./core";

/** Milkings from a date on, newest first. Deleted ones are left out. */
export async function listMilk(db: SQLiteDatabase, farmId: string, from = "0000"): Promise<MilkRecord[]> {
  const rows = await db.getAllAsync<Row>("SELECT * FROM milk WHERE farm_id = ? AND date >= ? AND deleted = 0 ORDER BY date DESC, created_at DESC", farmId, from);
  return rows.map(toMilk);
}

/** Corrects the liters of one milking (it syncs as a newer copy of the same record). */
export async function updateMilk(db: SQLiteDatabase, m: MilkRecord, liters: number): Promise<void> {
  const updated: MilkRecord = { ...m, liters, updatedAt: new Date().toISOString() };
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE milk SET liters = ?, updated_at = ? WHERE id = ?", liters, updated.updatedAt!, m.id);
    await outbox(db, m.farmId, "milk", m.id, "update", updated);
  });
}

/** Deletes a milking that was written by mistake. It stays as a tombstone so the deletion reaches the other phones. */
export async function deleteMilk(db: SQLiteDatabase, m: MilkRecord): Promise<void> {
  const gone: MilkRecord = { ...m, deleted: true, updatedAt: new Date().toISOString() };
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE milk SET deleted = 1, updated_at = ? WHERE id = ?", gone.updatedAt!, m.id);
    await outbox(db, m.farmId, "milk", m.id, "update", gone);
  });
}

/** Saves one milking: liters per cow (blank cows are skipped) or a single tank total without animal. */
export async function recordMilk(db: SQLiteDatabase, farmId: string, date: string, session: MilkRecord["session"], entries: { animalId?: string; liters: number }[]): Promise<number> {
  const now = new Date().toISOString();
  const valid = entries.filter((e) => e.liters > 0);
  await db.withTransactionAsync(async () => {
    for (const e of valid) {
      const m: MilkRecord = { id: randomUUID(), farmId, date, session, animalId: e.animalId, liters: e.liters, createdAt: now };
      await db.runAsync("INSERT INTO milk (id,farm_id,date,session,animal_id,liters,created_at) VALUES (?,?,?,?,?,?,?)", m.id, farmId, date, session, m.animalId ?? null, m.liters, now);
      await outbox(db, farmId, "milk", m.id, "insert", m);
    }
  });
  return valid.length;
}
