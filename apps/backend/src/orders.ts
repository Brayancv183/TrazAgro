import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { canSeeMoney, type CloudOrder, type OrderLine, type OrderStatus } from "@trazagro/shared";
import type { Db } from "./db";
import { farmRoles } from "./sync";
import { fixedWindow } from "./rateLimit";

/**
 * Orders of the Tienda. The phone sends each one with its own id, so repeating it after a lost signal never makes two.
 * The prices are the ones the app showed: TrazAgro confirms them before charging anything (nothing is paid here).
 */
const Line = z.object({
  id: z.string().max(64), name: z.string().min(1).max(120), qty: z.number().min(0).max(100_000), unitPrice: z.number().min(0).max(1e9),
  kind: z.enum(["vacuna", "medicina", "insumo", "herramienta"]), unit: z.string().max(30), service: z.boolean().optional(),
});
const NewOrder = z.object({
  id: z.string().min(8).max(64), farmId: z.string().max(64).optional(), farmName: z.string().max(120).optional(), place: z.string().max(200).optional(),
  lines: z.array(Line).max(60), quoted: z.array(z.string().max(300)).max(60),
}).refine((o) => o.lines.length + o.quoted.length > 0);
const Received = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

export type OrderSql = { id: string; user_id: string; farm_id: string | null; farm_name: string | null; place: string | null; lines: OrderLine[]; quoted: string[]; status: string; note: string | null; received_on: string | null; created_at: Date | string };
export const toOrder = (r: OrderSql): CloudOrder => ({
  id: r.id, farmId: r.farm_id ?? undefined, createdAt: new Date(r.created_at).toISOString(), lines: r.lines, quoted: r.quoted,
  status: r.status as OrderStatus, note: r.note ?? undefined, received: r.received_on ?? undefined,
});

export function orderRoutes(app: FastifyInstance, db: Db) {
  const perHour = fixedWindow(30, 3_600_000);

  app.post("/orders", { onRequest: [app.authenticate] }, async (req, reply) => {
    if (perHour.hit(req.user.sub)) return reply.code(429).send({ error: "Enviaste muchos pedidos seguidos. Intenta en una hora o escríbenos por WhatsApp." });
    const body = NewOrder.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "El pedido no es válido" });
    const o = body.data;
    // Whoever only looks at the farm, or doesn't see its money, doesn't order on its behalf.
    if (o.farmId) {
      const role = (await farmRoles(db, req.user.sub)).get(o.farmId);
      if (role && !canSeeMoney(role)) return reply.code(403).send({ error: "Tu rol no permite hacer pedidos de esta finca" });
      if (!role) o.farmId = undefined; // The farm hasn't reached the cloud yet: the order goes with its name.
    }
    await db.query(
      "INSERT INTO orders (id, user_id, farm_id, farm_name, place, lines, quoted) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING",
      [o.id, req.user.sub, o.farmId ?? null, o.farmName ?? null, o.place ?? null, JSON.stringify(o.lines), JSON.stringify(o.quoted)]);
    const [saved] = await db.query<OrderSql>("SELECT * FROM orders WHERE id = $1", [o.id]);
    if (!saved || saved.user_id !== req.user.sub) return reply.code(409).send({ error: "Ese pedido ya existe" });
    return toOrder(saved);
  });

  /** The person's orders and those of the farms whose money they see. */
  const mine = async (userId: string) => {
    const farms = [...(await farmRoles(db, userId))].filter(([, role]) => canSeeMoney(role)).map(([id]) => id);
    return { sql: "(user_id = $1 OR farm_id = ANY($2))", params: [userId, farms] as unknown[] };
  };

  app.get("/orders", { onRequest: [app.authenticate] }, async (req) => {
    const { sql, params } = await mine(req.user.sub);
    return (await db.query<OrderSql>(`SELECT * FROM orders WHERE ${sql} ORDER BY created_at DESC LIMIT 100`, params)).map(toOrder);
  });

  app.post<{ Params: { id: string } }>("/orders/:id/received", { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = Received.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Revisa la fecha" });
    const { sql, params } = await mine(req.user.sub);
    // The first phone that marks it wins: the products enter the inventory once.
    const [done] = await db.query("UPDATE orders SET received_on = $4, status = 'entregado', updated_at = now() WHERE id = $3 AND received_on IS NULL AND status <> 'cancelado' AND " + sql + " RETURNING id",
      [...params, req.params.id, body.data.date]);
    if (done) return { ok: true };
    const [o] = await db.query<{ status: string }>(`SELECT status FROM orders WHERE id = $3 AND ${sql}`, [...params, req.params.id]);
    if (!o) return reply.code(404).send({ error: "No encontramos ese pedido" });
    return reply.code(409).send({ error: o.status === "cancelado" ? "Ese pedido se canceló" : "Ese pedido ya se había recibido desde otro celular" });
  });
}
