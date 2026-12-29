import type { ProductKind } from "./domain";

/** Where an order of the Tienda is: TrazAgro moves it from the panel, the farm marks when it arrived. */
export const ORDER_STATUSES = ["nuevo", "cotizado", "entregado", "cancelado"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_STATUS_NAMES: Record<OrderStatus, string> = { nuevo: "Nuevo", cotizado: "Cotizado", entregado: "Entregado", cancelado: "Cancelado" };

/** Catalog items with the price per unit the app showed (after offers and plan discount). */
export interface OrderLine { id: string; name: string; qty: number; unitPrice: number; kind: ProductKind; unit: string; service?: boolean }

export interface CloudOrder {
  id: string;
  farmId?: string;
  createdAt: string;
  lines: OrderLine[];
  /** Quoted items and farm supplies to restock: their price is confirmed later. */
  quoted: string[];
  status: OrderStatus;
  /** What TrazAgro tells the farm about it ("Llega el jueves"). */
  note?: string;
  /** Day the farm marked it as arrived. */
  received?: string;
}

export const orderTotal = (o: Pick<CloudOrder, "lines">) => o.lines.reduce((n, l) => n + l.qty * l.unitPrice, 0);
