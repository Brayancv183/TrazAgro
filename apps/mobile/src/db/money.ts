/** Income and expenses (Costos). Re-exported by ./repo. */
import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import type { Movement, MovementKind } from "@trazagro/shared";
import { type Row, outbox, toMovement } from "./core";

export async function listMovements(db: SQLiteDatabase, farmId: string): Promise<Movement[]> {
  const rows = await db.getAllAsync<Row>("SELECT * FROM movements WHERE farm_id = ? ORDER BY date DESC, created_at DESC", farmId);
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
}

export async function insertMovement(db: SQLiteDatabase, input: NewMovementInput): Promise<Movement> {
  const m: Movement = { id: randomUUID(), ...input, createdAt: new Date().toISOString() };
  await db.runAsync(
    "INSERT INTO movements (id,farm_id,kind,category,amount,date,description,animal_id,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    m.id, m.farmId, m.kind, m.category, m.amount, m.date, m.description, m.animalId ?? null, m.createdAt,
  );
  await outbox(db, m.farmId, "movements", m.id, "insert", m);
  return m;
}

export async function createMovement(db: SQLiteDatabase, input: NewMovementInput): Promise<Movement> {
  let m!: Movement;
  await db.withTransactionAsync(async () => { m = await insertMovement(db, input); });
  return m;
}
