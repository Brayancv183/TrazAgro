/** Inventory products and their stock. Re-exported by ./repo. */
import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import { num, todayDay } from "@trazagro/shared";
import { newerStamp, type Product, type ProductKind, type StockMove } from "@trazagro/shared";
import { type Row, outbox, toEvent, toProduct } from "./core";
import { putEvent } from "./herd";
import { insertMovement } from "./money";

/** Products with their available stock: the starting amount, plus what came in and went out, minus every quantity events have used. */
export async function listProducts(db: SQLiteDatabase, farmId: string): Promise<Product[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT p.*, p.stock + COALESCE((SELECT SUM(m.quantity) FROM stock m WHERE m.product_id = p.id AND m.deleted = 0), 0)
       - COALESCE((SELECT SUM(e.quantity) FROM events e WHERE e.product_id = p.id AND e.deleted = 0), 0) AS available
     FROM products p WHERE p.farm_id = ? ORDER BY p.name`,
    farmId,
  );
  return rows.map((r) => ({ ...toProduct(r), stock: r.available }));
}

export interface ProductInput {
  id?: string;
  farmId: string;
  name: string;
  kind: ProductKind;
  unit: string;
  withdrawalMilkDays: number;
  withdrawalMeatDays: number;
  expiresOn?: string;
  minStock?: number;
  mlPerDose?: number;
  packSize?: number;
  packName?: string;
}

/** One record of units in (+) or out (−). Runs inside the caller's transaction. */
async function moveStock(db: SQLiteDatabase, farmId: string, productId: string, quantity: number, date: string, note: string) {
  const m: StockMove = { id: randomUUID(), farmId, productId, quantity, date, note, createdAt: new Date().toISOString() };
  await db.runAsync("INSERT INTO stock (id,farm_id,product_id,quantity,date,note,created_at) VALUES (?,?,?,?,?,?,?)", m.id, farmId, productId, quantity, date, note, m.createdAt);
  await outbox(db, farmId, "stock", m.id, "insert", m);
}

/**
 * Before a product changes its name or withdrawal days, the records written before events kept them get today's values,
 * so the treatments already given don't change. With `fixPast` (the days were wrong) every record gets the new ones.
 */
async function keepAppliedProduct(db: SQLiteDatabase, productId: string, next: Pick<Product, "name" | "withdrawalMilkDays" | "withdrawalMeatDays">, fixPast: boolean) {
  const row = await db.getFirstAsync<Row>("SELECT * FROM products WHERE id = ?", productId);
  const old = row ? toProduct(row) : undefined;
  if (!old || (old.name === next.name && old.withdrawalMilkDays === next.withdrawalMilkDays && old.withdrawalMeatDays === next.withdrawalMeatDays)) return;
  const events = (await db.getAllAsync<Row>(`SELECT * FROM events WHERE product_id = ? AND deleted = 0${fixPast ? "" : " AND product_name IS NULL"}`, productId)).map(toEvent);
  const p = fixPast ? next : old;
  for (const e of events) {
    await putEvent(db, { ...e, productName: p.name, withdrawalMilkDays: p.withdrawalMilkDays, withdrawalMeatDays: p.withdrawalMeatDays, updatedAt: newerStamp(e) }, "update");
  }
}

/** The product's starting amount: what the products.stock column holds. It never changes after the product is created. */
async function startingStock(db: SQLiteDatabase, id: string) {
  return (await db.getFirstAsync<{ stock: number }>("SELECT stock FROM products WHERE id = ?", id))?.stock ?? 0;
}

async function writeProduct(db: SQLiteDatabase, p: Omit<Product, "stock">, stock: number, op: "insert" | "update") {
  await db.runAsync(
    `INSERT INTO products (id,farm_id,name,kind,unit,stock,withdrawal_milk_days,withdrawal_meat_days,expires_on,min_stock,ml_per_dose,pack_size,pack_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, kind=excluded.kind, unit=excluded.unit, stock=excluded.stock,
       withdrawal_milk_days=excluded.withdrawal_milk_days, withdrawal_meat_days=excluded.withdrawal_meat_days, expires_on=excluded.expires_on, min_stock=excluded.min_stock, ml_per_dose=excluded.ml_per_dose,
       pack_size=excluded.pack_size, pack_name=excluded.pack_name`,
    p.id, p.farmId, p.name, p.kind, p.unit, stock, p.withdrawalMilkDays, p.withdrawalMeatDays, p.expiresOn ?? null, p.minStock ?? null, p.mlPerDose ?? null,
    p.packSize ?? null, p.packSize ? p.packName ?? "frasco" : null,
  );
  await outbox(db, p.farmId, "products", p.id, op, { ...p, stock, updatedAt: new Date().toISOString() });
}

/** Creates or edits a product. `addStock` is a purchase: it raises the stock and, with a price, books the expense. */
export async function saveProduct(db: SQLiteDatabase, input: ProductInput, addStock = 0, price = 0, date?: string, why = "Compra", fixPast = false): Promise<string> {
  const id = input.id ?? randomUUID();
  const p = { ...input, id, expiresOn: input.expiresOn || undefined, minStock: input.minStock || undefined, mlPerDose: input.mlPerDose || undefined, packSize: input.packSize || undefined, packName: input.packSize ? input.packName || "frasco" : undefined };
  await db.withTransactionAsync(async () => {
    if (input.id) await keepAppliedProduct(db, id, p, fixPast);
    await writeProduct(db, p, input.id ? await startingStock(db, id) : 0, input.id ? "update" : "insert");
    if (addStock > 0) await moveStock(db, p.farmId, id, addStock, date ?? todayDay(), why);
    if (addStock > 0 && price > 0) {
      await insertMovement(db, {
        farmId: p.farmId, kind: "gasto", category: input.kind === "herramienta" ? "Mantenimiento" : input.kind === "insumo" ? "Alimentación y sal" : "Sanidad",
        amount: price, date: date ?? todayDay(), description: `${why} de ${num(addStock)} ${p.unit} de ${p.name}`,
      });
    }
  });
  return id;
}

/**
 * Takes units out that were not used on an animal: damaged, expired, lent, given away or sold.
 * A sale with a price is booked as income in Costos ("Otros ingresos").
 */
export async function adjustStock(db: SQLiteDatabase, product: Product, remove: number, sale?: { price: number; date: string }): Promise<void> {
  await db.withTransactionAsync(async () => {
    await moveStock(db, product.farmId, product.id, -Math.min(remove, Math.max(0, product.stock)), sale?.date ?? todayDay(), sale ? "Venta" : "Salida");
    if (sale && sale.price > 0) {
      await insertMovement(db, {
        farmId: product.farmId, kind: "ingreso", category: "Otros ingresos", amount: sale.price, date: sale.date,
        description: `Venta de ${num(remove)} ${product.unit} de ${product.name}`,
      });
    }
  });
}
