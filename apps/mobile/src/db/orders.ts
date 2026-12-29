import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import type { CloudOrder, OrderLine, OrderStatus } from "@trazagro/shared";
import { api, ApiError } from "../lib/api";
import { getPref, listProducts, saveProduct, setPref } from "./repo";

/**
 * An order of the Tienda. TrazAgro receives it on the server (backend/src/orders.ts); this phone keeps a copy to show it
 * without signal and to send it when there is some. `sent` is true only once the server has it.
 */
export interface StoreOrder {
  id: string;
  date: string;
  /** Catalog items with the price per unit (after offers and plan discount). */
  lines: OrderLine[];
  /** Quoted items and farm supplies to restock: added by hand when they arrive (their price is confirmed later). */
  quoted: string[];
  received?: string;
  /** Undefined for the orders from before they went to the server: those were only sent by WhatsApp. */
  sent?: boolean;
  status?: OrderStatus;
  note?: string;
  /** Why the server refused it: it isn't tried again, and the person sees it. */
  problem?: string;
}

const key = (farmId: string) => `orders:${farmId}`;
const KEEP = 20;

export async function listOrders(db: SQLiteDatabase, farmId: string): Promise<StoreOrder[]> {
  try { return JSON.parse((await getPref(db, key(farmId))) ?? "[]") as StoreOrder[]; } catch { return []; }
}

const save = (db: SQLiteDatabase, farmId: string, list: StoreOrder[]) => {
  // An order that hasn't reached TrazAgro is never dropped to make room.
  const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date));
  return setPref(db, key(farmId), JSON.stringify(sorted.filter((o, i) => i < KEEP || o.sent === false)));
};

export async function rememberOrder(db: SQLiteDatabase, farmId: string, o: Pick<StoreOrder, "date" | "lines" | "quoted">): Promise<StoreOrder> {
  const order: StoreOrder = { ...o, id: randomUUID(), sent: false, status: "nuevo" };
  await save(db, farmId, [order, ...(await listOrders(db, farmId))]);
  return order;
}

const merge = (mine: StoreOrder | undefined, c: CloudOrder): StoreOrder => ({
  id: c.id, date: mine?.date ?? c.createdAt.slice(0, 10), lines: c.lines, quoted: c.quoted, sent: true, status: c.status, note: c.note, received: mine?.received ?? c.received,
});

/**
 * Sends one order. Returns true when the server has it; false when it waits for signal (or for a session). An order the
 * server refuses is an error to show.
 */
export async function sendOrder(db: SQLiteDatabase, token: string | undefined, farmId: string, order: StoreOrder): Promise<boolean> {
  if (!token) return false;
  const farm = await db.getFirstAsync<{ name: string; municipality: string; department: string; is_demo: number }>("SELECT name, municipality, department, is_demo FROM farms WHERE id = ?", farmId);
  try {
    const saved = await api.sendOrder(token, {
      id: order.id, lines: order.lines, quoted: order.quoted,
      ...(farm && !farm.is_demo ? { farmId, farmName: farm.name, place: [farm.municipality, farm.department].filter(Boolean).join(", ") } : {}),
    });
    await save(db, farmId, (await listOrders(db, farmId)).map((o) => (o.id === order.id ? merge(o, saved) : o)));
    return true;
  } catch (e) {
    if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 429) {
      await save(db, farmId, (await listOrders(db, farmId)).map((o) => (o.id === order.id ? { ...o, problem: e.message } : o)));
      throw e;
    }
    return false;
  }
}

/** Sends what was waiting and brings the state of every order, also the ones made on other phones of the farm. */
export async function syncOrders(db: SQLiteDatabase, token: string): Promise<void> {
  const farms = await db.getAllAsync<{ id: string }>("SELECT id FROM farms");
  for (const { id } of farms) {
    for (const o of await listOrders(db, id)) if (o.sent === false && !o.problem) await sendOrder(db, token, id, o).catch(() => false);
  }
  const cloud = await api.orders(token);
  for (const { id } of farms) {
    const mine = await listOrders(db, id);
    const known = new Map(mine.map((o) => [o.id, o]));
    const here = cloud.filter((c) => known.has(c.id) || c.farmId === id);
    if (!here.length) continue;
    const seen = new Set(here.map((c) => c.id));
    await save(db, id, [...here.map((c) => merge(known.get(c.id), c)), ...mine.filter((o) => !seen.has(o.id))]);
  }
}

/**
 * "Me llegó": every catalog line except services (Plan GPS) goes into the inventory (adding to the product with the same name, or creating it)
 * with its price booked as an expense in Costos ("Pedido recibido de…"). The server is asked first, so two phones of the farm can't add it twice.
 */
export async function receiveOrder(db: SQLiteDatabase, token: string | undefined, farmId: string, order: StoreOrder, date: string) {
  if (order.sent) {
    if (!token) throw new ApiError(0, "Inicia sesión para marcar que llegó.");
    await api.orderReceived(token, order.id, date);
  }
  const products = await listProducts(db, farmId);
  for (const l of order.lines.filter((x) => !x.service)) {
    const existing = products.find((p) => p.name.toLowerCase() === l.name.toLowerCase());
    const base = existing ? { ...existing, farmId } : { farmId, name: l.name, kind: l.kind, unit: l.unit, withdrawalMilkDays: 0, withdrawalMeatDays: 0 };
    await saveProduct(db, base, l.qty, l.qty * l.unitPrice, date, "Pedido recibido");
  }
  await save(db, farmId, (await listOrders(db, farmId)).map((o) => (o.id === order.id ? { ...o, received: date, status: "entregado" } : o)));
}
