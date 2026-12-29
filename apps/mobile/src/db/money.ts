/** Income and expenses (Costos). Re-exported by ./repo. */
import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import { newerStamp, type Movement, type MovementKind } from "@trazagro/shared";
import { type Row, outbox, toMovement } from "./core";

export async function listMovements(db: SQLiteDatabase, farmId: string): Promise<Movement[]> {
  const rows = await db.getAllAsync<Row>("SELECT * FROM movements WHERE farm_id = ? AND deleted = 0 ORDER BY date DESC, created_at DESC", farmId);
  return rows.map(toMovement);
}

export interface NewMovementInput {
  farmId: string;
  kind: MovementKind;
  category: string;
  amount: number;
  date: string;
  description: string;
  animalId?: string;
  /** Milk sales. */
  liters?: number;
  unitPrice?: number;
}

export async function insertMovement(db: SQLiteDatabase, input: NewMovementInput): Promise<Movement> {
  const m: Movement = { id: randomUUID(), ...input, createdAt: new Date().toISOString() };
  await putMovement(db, m, "insert");
  return m;
}

/** Writes a movement whole, new or corrected, with its outbox row. Runs inside the caller's transaction. */
export async function putMovement(db: SQLiteDatabase, m: Movement, op: "insert" | "update"): Promise<void> {
  await db.runAsync(
    `INSERT INTO movements (id,farm_id,kind,category,amount,date,description,animal_id,receipt_uri,liters,unit_price,milk_from,created_at,updated_at,deleted) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET kind=excluded.kind, category=excluded.category, amount=excluded.amount, date=excluded.date, description=excluded.description,
       liters=excluded.liters, unit_price=excluded.unit_price, milk_from=excluded.milk_from, updated_at=excluded.updated_at, deleted=excluded.deleted`,
    m.id, m.farmId, m.kind, m.category, m.amount, m.date, m.description, m.animalId ?? null, m.receiptUri ?? null, m.liters ?? null, m.unitPrice ?? null,
    m.milkFrom ?? null, m.createdAt, m.updatedAt ?? null, m.deleted ? 1 : 0,
  );
  await outbox(db, m.farmId, "movements", m.id, op, m);
}

/** Corrects an expense or income on every phone that sees the farm's books. */
export async function updateMovement(db: SQLiteDatabase, m: Movement, edit: Pick<Movement, "category" | "amount" | "date" | "description">): Promise<void> {
  const amountChanged = edit.amount !== m.amount;
  // A milk sale corrected by its total no longer matches its price per liter.
  const next: Movement = { ...m, ...edit, unitPrice: amountChanged && m.liters ? edit.amount / m.liters : m.unitPrice, updatedAt: newerStamp(m) };
  await db.withTransactionAsync(() => putMovement(db, next, "update"));
}

/** Deletes a movement written by mistake (a tombstone, so it also goes away on the other phones). */
export async function deleteMovement(db: SQLiteDatabase, m: Movement): Promise<void> {
  await db.withTransactionAsync(() => putMovement(db, { ...m, deleted: true, updatedAt: newerStamp(m) }, "update"));
}

export async function createMovement(db: SQLiteDatabase, input: NewMovementInput): Promise<Movement> {
  let m!: Movement;
  await db.withTransactionAsync(async () => { m = await insertMovement(db, input); });
  return m;
}
