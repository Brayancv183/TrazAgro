/** Row mappers, the sync outbox and device prefs shared by the other repo modules. Re-exported by ./repo. */
import type { SQLiteDatabase } from "expo-sqlite";
import { SIGNED_TABLES, type Animal, type AnimalEvent, type Farm, type MilkRecord, type Movement, type Product, type SyncTable } from "@trazagro/shared";

export type Row = Record<string, any>;

export const toFarm = (r: Row): Farm => ({
  id: r.id, name: r.name, municipality: r.municipality, department: r.department,
  hectares: r.hectares ?? undefined, icaRegistration: r.ica_registration ?? undefined,
  milkPrice: r.milk_price ?? undefined, milkAutoFrom: r.milk_auto_from ?? undefined,
  createdAt: r.created_at, updatedAt: r.updated_at,
});

export const toAnimal = (r: Row): Animal => ({
  id: r.id, farmId: r.farm_id, lotId: r.lot_id ?? undefined, tagVisual: r.tag_visual ?? undefined,
  rfid: r.rfid ?? undefined, name: r.name ?? undefined, sex: r.sex, breed: r.breed ?? undefined,
  birthDate: r.birth_date, origin: r.origin, motherId: r.mother_id ?? undefined, fatherId: r.father_id ?? undefined,
  sireNote: r.sire_note ?? undefined, priorCalvings: r.prior_calvings || undefined, tags: parseTags(r.tags), status: r.status, createdAt: r.created_at, updatedAt: r.updated_at,
});

function parseTags(raw: unknown): string[] | undefined {
  if (typeof raw !== "string" || !raw) return undefined;
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) && list.length ? list.map(String) : undefined;
  } catch {
    return undefined;
  }
}

export const toEvent = (r: Row): AnimalEvent => ({
  id: r.id, farmId: r.farm_id, animalId: r.animal_id, type: r.type, date: r.date,
  productId: r.product_id ?? undefined, dose: r.dose ?? undefined, quantity: r.quantity ?? undefined, weightKg: r.weight_kg ?? undefined,
  weightMethod: r.weight_method ?? undefined, calfId: r.calf_id ?? undefined, symptom: r.symptom ?? undefined, sireId: r.sire_id ?? undefined, notes: r.notes ?? undefined,
  productName: r.product_name ?? undefined, withdrawalMilkDays: r.withdrawal_milk_days ?? undefined, withdrawalMeatDays: r.withdrawal_meat_days ?? undefined,
  createdBy: r.created_by ?? undefined, createdAt: r.created_at, updatedAt: r.updated_at ?? undefined, deleted: r.deleted ? true : undefined,
});

export const toProduct = (r: Row): Product => ({
  id: r.id, farmId: r.farm_id, name: r.name, kind: r.kind, unit: r.unit, stock: r.stock,
  withdrawalMilkDays: r.withdrawal_milk_days, withdrawalMeatDays: r.withdrawal_meat_days, expiresOn: r.expires_on ?? undefined,
  minStock: r.min_stock ?? undefined, mlPerDose: r.ml_per_dose ?? undefined,
  packSize: r.pack_size ?? undefined, packName: r.pack_name ?? undefined,
});

async function isDemoFarm(db: SQLiteDatabase, farmId: string) {
  const r = await db.getFirstAsync<{ is_demo: number }>("SELECT is_demo FROM farms WHERE id = ?", farmId);
  return !!r?.is_demo;
}

let outboxListener: (() => void) | undefined;
/** Called after every change waiting to go up (the automatic backup, sync/auto.ts, listens to it). */
export function setOutboxListener(fn: (() => void) | undefined) { outboxListener = fn; }

export async function outbox(db: SQLiteDatabase, farmId: string, table: string, id: string, op: "insert" | "update", payload: object) {
  if (await isDemoFarm(db, farmId)) return;
  // Who wrote it, for «quién anotó». The server checks it; without a session yet, the first sync fills it in.
  if (op === "insert" && SIGNED_TABLES.includes(table as SyncTable) && !(payload as { createdBy?: string }).createdBy) {
    const me = await getPref(db, "me");
    if (me) {
      payload = { ...payload, createdBy: me };
      await db.runAsync(`UPDATE ${table} SET created_by = ? WHERE id = ? AND created_by IS NULL`, me, id);
    }
  }
  await db.runAsync(
    "INSERT INTO sync_outbox (table_name, record_id, op, payload, created_at) VALUES (?,?,?,?,?)",
    table, id, op, JSON.stringify(payload), new Date().toISOString(),
  );
  outboxListener?.();
}

export const toMovement = (r: Row): Movement => ({
  id: r.id, farmId: r.farm_id, kind: r.kind, category: r.category, amount: r.amount, date: r.date,
  description: r.description, animalId: r.animal_id ?? undefined, receiptUri: r.receipt_uri ?? undefined, createdAt: r.created_at,
  liters: r.liters ?? undefined, unitPrice: r.unit_price ?? undefined, milkFrom: r.milk_from ?? undefined, createdBy: r.created_by ?? undefined,
  updatedAt: r.updated_at ?? undefined, deleted: r.deleted ? true : undefined,
});

/** Device-only settings (current farm, theme…). Never synced. */
export async function getPref(db: SQLiteDatabase, key: string): Promise<string | undefined> {
  return (await db.getFirstAsync<{ value: string }>("SELECT value FROM prefs WHERE key = ?", key))?.value;
}

export async function setPref(db: SQLiteDatabase, key: string, value: string) {
  await db.runAsync("INSERT INTO prefs (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value);
}

export const toMilk = (r: Row): MilkRecord => ({
  id: r.id, farmId: r.farm_id, date: r.date, session: r.session, animalId: r.animal_id ?? undefined, liters: r.liters, use: r.use ?? undefined,
  createdBy: r.created_by ?? undefined, createdAt: r.created_at, updatedAt: r.updated_at ?? undefined,
});
