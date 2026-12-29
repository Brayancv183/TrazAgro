import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { appliedProduct, canManageTeam, normalizePhone, todayDay, type AnimalEvent, type Product } from "@trazagro/shared";
import type { Db } from "./db";
import { roomForAnimal } from "./plans";
import { farmRoles, lockRecords } from "./sync";

/**
 * Passing an animal to another TrazAgro user when it is sold: the seller names the buyer's phone, the buyer sees the
 * offer and accepts it into one of their farms. The animal arrives with its whole history (vaccines, weighings, births…)
 * under new ids in the buyer's farm, and in the seller's farm it is marked as sold. Both farms get it on their next sync.
 */
const Offer = z.object({ farmId: z.string().min(1), animalId: z.string().min(1), toPhone: z.string().min(7).max(20), price: z.number().int().min(0).optional() });
const Accept = z.object({ farmId: z.string().min(1) });

export interface IncomingTransfer { id: string; fromFarm: string; animal: { name?: string; tagVisual?: string; sex?: string; breed?: string; birthDate?: string }; events: number; price?: number; createdAt: string }

async function put(t: Db, table: string, id: string, farmId: string, payload: Record<string, unknown>) {
  await t.query(
    `INSERT INTO records (table_name, id, farm_id, payload) VALUES ($1,$2,$3,$4)
     ON CONFLICT (table_name, id) DO UPDATE SET payload = EXCLUDED.payload, origin = NULL, seq = nextval('change_seq'), received_at = now()`,
    [table, id, farmId, JSON.stringify(payload)],
  );
}

/** An animal's records without the deleted ones, each with the product's name and withdrawal days written in it. */
async function historyOf(db: Db, farmId: string, animalId: string): Promise<AnimalEvent[]> {
  const events = await db.query<{ payload: AnimalEvent }>("SELECT payload FROM records WHERE table_name = 'events' AND farm_id = $1 AND payload->>'animalId' = $2", [farmId, animalId]);
  const products = (await db.query<{ payload: Product }>("SELECT payload FROM records WHERE table_name = 'products' AND farm_id = $1", [farmId])).map((r) => r.payload);
  return events.map((r) => r.payload).filter((e) => !e.deleted).map((e) => {
    const p = appliedProduct(e, products);
    return p ? { ...e, productName: p.name, withdrawalMilkDays: p.withdrawalMilkDays ?? 0, withdrawalMeatDays: p.withdrawalMeatDays ?? 0 } : e;
  });
}

export function transferRoutes(app: FastifyInstance, db: Db) {
  app.post("/transfers", { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = Offer.safeParse(req.body);
    const phone = body.success ? normalizePhone(body.data.toPhone) : undefined;
    if (!body.success || !phone) return reply.code(400).send({ error: "Escribe un celular colombiano válido" });
    const { farmId, animalId, price } = body.data;
    const role = (await farmRoles(db, req.user.sub)).get(farmId);
    // Giving an animal away is a sale: only those who handle the farm's business, never a cowhand.
    if (!role || !canManageTeam(role)) return reply.code(403).send({ error: "Solo el dueño o un administrador pueden pasar animales a otra persona" });
    const [animal] = await db.query<{ payload: Record<string, unknown> }>("SELECT payload FROM records WHERE table_name = 'animals' AND id = $1 AND farm_id = $2", [animalId, farmId]);
    if (!animal) return reply.code(404).send({ error: "Este animal todavía no está en la nube. Guárdalo en la nube y vuelve a intentar." });
    if ((animal.payload.status ?? "activo") !== "activo") return reply.code(409).send({ error: "Este animal ya no está activo en la finca (vendido, muerto o dado de baja)" });
    const [pending] = await db.query("SELECT 1 FROM transfers WHERE from_farm = $1 AND animal_id = $2 AND status = 'pendiente'", [farmId, animalId]);
    if (pending) return reply.code(409).send({ error: "Este animal ya tiene un pase pendiente: espera a que lo acepten o lo rechacen" });
    const events = await historyOf(db, farmId, animalId);
    const [farm] = await db.query<{ payload: { name?: string } }>("SELECT payload FROM records WHERE table_name = 'farms' AND id = $1", [farmId]);
    const id = randomUUID();
    await db.query(
      "INSERT INTO transfers (id, from_user, from_farm, from_farm_name, animal_id, to_phone, price, payload) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
      [id, req.user.sub, farmId, farm?.payload.name ?? "Una finca", animalId, phone, price ?? null, JSON.stringify({ animal: animal.payload, events })],
    );
    return { id };
  });

  app.get("/transfers/incoming", { onRequest: [app.authenticate] }, async (req) => {
    const rows = await db.query<{ id: string; from_farm_name: string; payload: { animal: Record<string, string>; events: unknown[] }; price: number | null; created_at: string | Date }>(
      "SELECT id, from_farm_name, payload, price, created_at FROM transfers WHERE to_phone = $1 AND status = 'pendiente' ORDER BY created_at DESC", [req.user.phone],
    );
    const list: IncomingTransfer[] = rows.map((r) => ({
      id: r.id, fromFarm: r.from_farm_name, price: r.price ?? undefined, createdAt: new Date(r.created_at).toISOString(), events: r.payload.events.length,
      animal: { name: r.payload.animal.name, tagVisual: r.payload.animal.tagVisual, sex: r.payload.animal.sex, breed: r.payload.animal.breed, birthDate: r.payload.animal.birthDate },
    }));
    return list;
  });

  app.post<{ Params: { id: string } }>("/transfers/:id/accept", { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = Accept.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Elige la finca" });
    const role = (await farmRoles(db, req.user.sub)).get(body.data.farmId);
    if (!role || !canManageTeam(role)) return reply.code(403).send({ error: "Solo el dueño o un administrador pueden recibir animales en esa finca" });
    const [tr] = await db.query<{ from_farm: string; from_farm_name: string; animal_id: string; to_phone: string; status: string; price: number | null; payload: { animal: Record<string, unknown>; events: Record<string, unknown>[] } }>(
      "SELECT from_farm, from_farm_name, animal_id, to_phone, status, price, payload FROM transfers WHERE id = $1", [req.params.id],
    );
    if (!tr || tr.to_phone !== req.user.phone) return reply.code(404).send({ error: "No encontramos ese animal para ti" });
    if (tr.status !== "pendiente") return reply.code(409).send({ error: "Este animal ya fue recibido o rechazado" });
    const now = new Date().toISOString();
    const today = todayDay();
    const newId = randomUUID();
    // Sold, dead or given away since the offer: it can't arrive twice.
    const [still] = await db.query<{ payload: Record<string, unknown> }>("SELECT payload FROM records WHERE table_name = 'animals' AND id = $1 AND farm_id = $2", [tr.animal_id, tr.from_farm]);
    if (!still || (still.payload.status ?? "activo") !== "activo") {
      await db.query("UPDATE transfers SET status = 'rechazado' WHERE id = $1", [req.params.id]);
      return reply.code(409).send({ error: "Ese animal ya no está disponible en la finca de quien te lo pasó" });
    }
    const full = await roomForAnimal(db, body.data.farmId);
    if (full) return reply.code(403).send({ error: full });
    const done = await db.tx(async (t) => {
      // Claim the offer first: two taps on «Aceptar» (or two phones) can't bring the animal in twice.
      const claimed = await t.query("UPDATE transfers SET status = 'aceptado', accepted_farm = $2, accepted_at = now() WHERE id = $1 AND status = 'pendiente' RETURNING id", [req.params.id, body.data.farmId]);
      if (!claimed.length) return false;
      await lockRecords(t);
      // As they are now: a treatment given after the offer, and its withdrawal days, must reach the buyer too.
      const animal = still.payload;
      const events = await historyOf(t, tr.from_farm, tr.animal_id);
      // Buyer's farm: the animal with its history, new ids, no lot or mother (they belong to the other farm).
      await put(t, "animals", newId, body.data.farmId, { ...animal, id: newId, farmId: body.data.farmId, lotId: undefined, motherId: undefined, fatherId: undefined, origin: "comprado", status: "activo", createdAt: now, updatedAt: now });
      for (const e of events) {
        const eid = randomUUID();
        await put(t, "events", eid, body.data.farmId, { ...e, id: eid, farmId: body.data.farmId, animalId: newId, productId: undefined, quantity: undefined, calfId: undefined, sireId: undefined, createdBy: undefined });
      }
      const noteId = randomUUID();
      await put(t, "events", noteId, body.data.farmId, { id: noteId, farmId: body.data.farmId, animalId: newId, type: "nota", date: today, notes: `Llegó de ${tr.from_farm_name} con su historial (TrazAgro)`, createdAt: now });
      // Seller's farm: the animal is sold.
      const [old] = await t.query<{ payload: Record<string, unknown> }>("SELECT payload FROM records WHERE table_name = 'animals' AND id = $1", [tr.animal_id]);
      if (old) await put(t, "animals", tr.animal_id, tr.from_farm, { ...old.payload, status: "vendido", updatedAt: now });
      const exitId = randomUUID();
      await put(t, "events", exitId, tr.from_farm, { id: exitId, farmId: tr.from_farm, animalId: tr.animal_id, type: "baja", date: today, notes: `Vendido para cría o leche · a otro usuario de TrazAgro (${tr.to_phone})`, createdAt: now });
      // The price goes to the books of both farms, as when an animal is bought or sold by hand in the app.
      if (tr.price && tr.price > 0) {
        const label = String(animal.name ?? (animal.tagVisual ? `#${animal.tagVisual}` : "animal"));
        const buy = randomUUID();
        await put(t, "movements", buy, body.data.farmId, { id: buy, farmId: body.data.farmId, kind: "gasto", category: "Compra de animales", amount: tr.price, date: today, description: `Compra de ${label} a ${tr.from_farm_name}`, animalId: newId, createdAt: now });
        const sell = randomUUID();
        await put(t, "movements", sell, tr.from_farm, { id: sell, farmId: tr.from_farm, kind: "ingreso", category: "Venta de animales", amount: tr.price, date: today, description: `Venta de ${label} a otro usuario de TrazAgro (${tr.to_phone})`, animalId: tr.animal_id, createdAt: now });
      }
      return true;
    });
    if (!done) return reply.code(409).send({ error: "Este animal ya fue recibido o rechazado" });
    return { animalId: newId };
  });

  app.post<{ Params: { id: string } }>("/transfers/:id/reject", { onRequest: [app.authenticate] }, async (req, reply) => {
    const res = await db.query("UPDATE transfers SET status = 'rechazado' WHERE id = $1 AND to_phone = $2 AND status = 'pendiente' RETURNING id", [req.params.id, req.user.phone]);
    if (!res.length) return reply.code(404).send({ error: "No encontramos ese animal para ti" });
    return { ok: true };
  });
}
