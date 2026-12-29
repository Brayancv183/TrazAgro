/** Farms and lots. Re-exported by ./repo. */
import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import { newerStamp, type Animal, type AnimalEvent, type Farm, type Lot } from "@trazagro/shared";
import { type Row, getPref, outbox, toAnimal, toFarm } from "./core";

export interface FarmSummary extends Farm {
  animalCount: number;
  isDemo: boolean;
}

export async function listFarms(db: SQLiteDatabase): Promise<FarmSummary[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT f.*, (SELECT COUNT(*) FROM animals a WHERE a.farm_id = f.id AND a.status = 'activo') AS animal_count
     FROM farms f ORDER BY f.name`,
  );
  return rows.map((r) => ({ ...toFarm(r), animalCount: r.animal_count, isDemo: !!r.is_demo }));
}

export async function getFarm(db: SQLiteDatabase, id: string): Promise<Farm | null> {
  const r = await db.getFirstAsync<Row>("SELECT * FROM farms WHERE id = ?", id);
  return r ? toFarm(r) : null;
}

export async function listLots(db: SQLiteDatabase, farmId: string): Promise<Lot[]> {
  const rows = await db.getAllAsync<Row>("SELECT * FROM lots WHERE farm_id = ? ORDER BY name", farmId);
  return rows.map((r) => ({ id: r.id, farmId: r.farm_id, name: r.name, purpose: r.purpose ?? undefined, maxDays: r.max_days ?? undefined, restDays: r.rest_days ?? undefined,
    hectares: r.hectares ?? undefined, capacity: r.capacity ?? undefined }));
}

export interface NewFarmInput {
  name: string;
  municipality: string;
  department: string;
  hectares?: number;
  icaRegistration?: string;
}

/** Creates a real farm with a first lot. Both go to the outbox so they reach the server. */
export async function createFarm(db: SQLiteDatabase, input: NewFarmInput): Promise<Farm> {
  const now = new Date().toISOString();
  const farm: Farm = { id: randomUUID(), ...input, createdAt: now, updatedAt: now };
  const lot: Lot = { id: randomUUID(), farmId: farm.id, name: "Lote 1" };
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "INSERT INTO farms (id,name,municipality,department,hectares,ica_registration,is_demo,created_at,updated_at) VALUES (?,?,?,?,?,?,0,?,?)",
      farm.id, farm.name, farm.municipality, farm.department, farm.hectares ?? null, farm.icaRegistration ?? null, now, now,
    );
    await outbox(db, farm.id, "farms", farm.id, "insert", farm);
    await db.runAsync("INSERT INTO lots (id,farm_id,name) VALUES (?,?,?)", lot.id, lot.farmId, lot.name);
    await outbox(db, farm.id, "lots", lot.id, "insert", lot);
  });
  return farm;
}


/** Farms shown on this phone: the demo ones can be hidden once there is a real farm. */
export async function listFarmsVisible(db: SQLiteDatabase): Promise<FarmSummary[]> {
  const hide = (await getPref(db, "hide_demo")) === "1";
  const all = await listFarms(db);
  return hide && all.some((f) => !f.isDemo) ? all.filter((f) => !f.isDemo) : all;
}

// Lots and products have no updated_at column; their payload carries `updatedAt` so the server's
// last-write-wins accepts the edit.

export async function updateFarm(db: SQLiteDatabase, id: string, input: NewFarmInput): Promise<void> {
  const old = await getFarm(db, id);
  if (!old) return;
  const now = new Date().toISOString();
  const farm: Farm = { ...old, ...input, updatedAt: now };
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE farms SET name=?, municipality=?, department=?, hectares=?, ica_registration=?, updated_at=? WHERE id=?",
      farm.name, farm.municipality, farm.department, farm.hectares ?? null, farm.icaRegistration ?? null, now, id);
    await outbox(db, id, "farms", id, "update", farm);
  });
}

/** Milk price per liter of the farm, and whether each milking adds its income by itself from now on. */
export async function saveMilkPrice(db: SQLiteDatabase, id: string, price: number, auto: boolean): Promise<void> {
  const old = await getFarm(db, id);
  if (!old) return;
  const now = newerStamp(old);
  // Already on: the start stays, so milkings written since then are not left out.
  const farm: Farm = { ...old, milkPrice: price, milkAutoFrom: auto ? old.milkAutoFrom ?? now : undefined, updatedAt: now };
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE farms SET milk_price = ?, milk_auto_from = ?, updated_at = ? WHERE id = ?", price, farm.milkAutoFrom ?? null, now, id);
    await outbox(db, id, "farms", id, "update", farm);
  });
}

export async function saveLot(db: SQLiteDatabase, input: { id?: string; farmId: string; name: string; purpose?: string; maxDays?: number; restDays?: number; hectares?: number; capacity?: number }): Promise<Lot> {
  const lot: Lot = {
    id: input.id ?? randomUUID(), farmId: input.farmId, name: input.name, purpose: input.purpose || undefined,
    maxDays: input.maxDays || undefined, restDays: input.restDays || undefined, hectares: input.hectares || undefined, capacity: input.capacity || undefined,
  };
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "INSERT INTO lots (id,farm_id,name,purpose,max_days,rest_days,hectares,capacity) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, purpose=excluded.purpose, max_days=excluded.max_days, rest_days=excluded.rest_days, hectares=excluded.hectares, capacity=excluded.capacity",
      lot.id, lot.farmId, lot.name, lot.purpose ?? null, lot.maxDays ?? null, lot.restDays ?? null, lot.hectares ?? null, lot.capacity ?? null);
    await outbox(db, lot.farmId, "lots", lot.id, input.id ? "update" : "insert", { ...lot, updatedAt: new Date().toISOString() });
  });
  return lot;
}

/**
 * Deletes a lot on every phone of the farm (a tombstone with `deleted`, like milk). Its animals, sold or dead ones too,
 * stay in the farm without a lot; their history is not touched.
 */
export async function deleteLot(db: SQLiteDatabase, lot: Lot): Promise<number> {
  const now = new Date().toISOString();
  const inLot = (await db.getAllAsync<Row>("SELECT * FROM animals WHERE lot_id = ?", lot.id)).map(toAnimal);
  await db.withTransactionAsync(async () => {
    for (const a of inLot) {
      await db.runAsync("UPDATE animals SET lot_id = NULL, updated_at = ? WHERE id = ?", now, a.id);
      await outbox(db, a.farmId, "animals", a.id, "update", { ...a, lotId: undefined, updatedAt: now });
    }
    await db.runAsync("DELETE FROM lots WHERE id = ?", lot.id);
    await outbox(db, lot.farmId, "lots", lot.id, "update", { ...lot, deleted: true, updatedAt: now });
  });
  return inLot.filter((a) => a.status === "activo").length;
}

/** Moves animals to a lot: updates each animal and leaves a "traslado" event in its history. */
export async function moveAnimals(db: SQLiteDatabase, animals: Animal[], lot: Lot, date: string): Promise<void> {
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (const a of animals) {
      if (a.lotId === lot.id) continue;
      await db.runAsync("UPDATE animals SET lot_id = ?, updated_at = ? WHERE id = ?", lot.id, now, a.id);
      await outbox(db, a.farmId, "animals", a.id, "update", { ...a, lotId: lot.id, updatedAt: now });
      const e: AnimalEvent = { id: randomUUID(), farmId: a.farmId, animalId: a.id, type: "traslado", date, notes: lot.name, createdAt: now };
      await db.runAsync("INSERT INTO events (id,farm_id,animal_id,type,date,notes,created_at) VALUES (?,?,?,?,?,?,?)", e.id, e.farmId, e.animalId, e.type, e.date, lot.name, now);
      await outbox(db, a.farmId, "events", e.id, "insert", e);
    }
  });
}
