import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import type { ProductKind } from "@trazagro/shared";
import { getPref, listProducts, saveProduct, setPref } from "./repo";

/** An order sent from the Tienda, kept on this phone so its arrival can go into the inventory. */
export interface StoreOrder {
  id: string;
  date: string;
  /** Catalog items with the price paid per unit (after offers and plan discount). */
  lines: { id: string; name: string; qty: number; unitPrice: number; kind: ProductKind; unit: string; service?: boolean }[];
  /** Quoted items and farm supplies to restock: added by hand when they arrive (their price is confirmed later). */
  quoted: string[];
  received?: string;
}

const key = (farmId: string) => `orders:${farmId}`;

export async function listOrders(db: SQLiteDatabase, farmId: string): Promise<StoreOrder[]> {
  try { return JSON.parse((await getPref(db, key(farmId))) ?? "[]") as StoreOrder[]; } catch { return []; }
}

export async function rememberOrder(db: SQLiteDatabase, farmId: string, o: Omit<StoreOrder, "id">) {
  const list = [{ ...o, id: randomUUID() }, ...(await listOrders(db, farmId))].slice(0, 10);
  await setPref(db, key(farmId), JSON.stringify(list));
}

/**
 * "Me llegó": every catalog line except services (Plan GPS) goes into the inventory (adding to the product with the same name, or creating it)
 * with its price booked as an expense in Costos ("Pedido recibido de…").
 */
export async function receiveOrder(db: SQLiteDatabase, farmId: string, order: StoreOrder, date: string) {
  const products = await listProducts(db, farmId);
  for (const l of order.lines.filter((x) => !x.service)) {
    const existing = products.find((p) => p.name.toLowerCase() === l.name.toLowerCase());
    const base = existing
      ? { id: existing.id, farmId, name: existing.name, kind: existing.kind, unit: existing.unit, withdrawalMilkDays: existing.withdrawalMilkDays, withdrawalMeatDays: existing.withdrawalMeatDays, expiresOn: existing.expiresOn, minStock: existing.minStock, mlPerDose: existing.mlPerDose, packSize: existing.packSize, packName: existing.packName }
      : { farmId, name: l.name, kind: l.kind, unit: l.unit, withdrawalMilkDays: 0, withdrawalMeatDays: 0 };
    await saveProduct(db, base, l.qty, l.qty * l.unitPrice, date, "Pedido recibido");
  }
  const list = (await listOrders(db, farmId)).map((o) => (o.id === order.id ? { ...o, received: date } : o));
  await setPref(db, key(farmId), JSON.stringify(list));
}
