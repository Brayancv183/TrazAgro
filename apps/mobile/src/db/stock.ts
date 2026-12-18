/** Inventory products and their stock. Re-exported by ./repo. */
import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import { num } from "@trazagro/shared";
import type { Product, ProductKind } from "@trazagro/shared";
import { type Row, outbox, toProduct } from "./core";
import { insertMovement } from "./money";

/** Products with their available stock: purchased stock minus every quantity events have used. */
export async function listProducts(db: SQLiteDatabase, farmId: string): Promise<Product[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT p.*, p.stock - COALESCE((SELECT SUM(e.quantity) FROM events e WHERE e.product_id = p.id), 0) AS available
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

/** Raw purchased stock (before uses): what the products.stock column holds. */
async function purchasedStock(db: SQLiteDatabase, id: string) {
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
export async function saveProduct(db: SQLiteDatabase, input: ProductInput, addStock = 0, price = 0, date?: string, why = "Compra"): Promise<string> {
  const id = input.id ?? randomUUID();
  const p = { ...input, id, expiresOn: input.expiresOn || undefined, minStock: input.minStock || undefined, mlPerDose: input.mlPerDose || undefined, packSize: input.packSize || undefined, packName: input.packSize ? input.packName || "frasco" : undefined };
  await db.withTransactionAsync(async () => {
    const stock = (input.id ? await purchasedStock(db, id) : 0) + addStock;
    await writeProduct(db, p, stock, input.id ? "update" : "insert");
    if (addStock > 0 && price > 0) {
      await insertMovement(db, {
        farmId: p.farmId, kind: "gasto", category: input.kind === "herramienta" ? "Mantenimiento" : input.kind === "insumo" ? "Alimentación y sal" : "Sanidad",
        amount: price, date: date ?? new Date().toISOString().slice(0, 10), description: `${why} de ${num(addStock)} ${p.unit} de ${p.name}`,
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
    const stock = Math.max(0, (await purchasedStock(db, product.id)) - remove);
    const { stock: _available, ...rest } = product;
    await writeProduct(db, rest, stock, "update");
    if (sale && sale.price > 0) {
      await insertMovement(db, {
        farmId: product.farmId, kind: "ingreso", category: "Otros ingresos", amount: sale.price, date: sale.date,
        description: `Venta de ${num(remove)} ${product.unit} de ${product.name}`,
      });
    }
  });
}
