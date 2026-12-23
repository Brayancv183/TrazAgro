import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ANIMAL_DOCS, canManageTeam, canSeeMoney, canWrite, TRASH_DAYS, type PlanId } from "@trazagro/shared";
import type { Db } from "./db";
import { farmRoles } from "./sync";
import { ownerOf, planOf } from "./plans";
import { fixedWindow } from "./rateLimit";
import { photoBase64, photoKey, sweepStorage, type PhotoStore } from "./storage";

/**
 * Photos backed up in the cloud. The phone uploads each photo once (base64) and other phones of the farm download the
 * ones they don't have. The bytes go to object storage when it is set up (storage.ts); otherwise they stay in the database.
 */
const Upload = z.object({
  id: z.string().min(1).max(64),
  farmId: z.string().min(1).max(64),
  animalId: z.string().max(64).optional(),
  eventId: z.string().max(64).optional(),
  productId: z.string().max(64).optional(),
  /** A receipt of a Costos movement: only those who see the money can upload or see it. */
  movementId: z.string().max(64).optional(),
  /** A paper of the animal (certificado de pureza…): a photo or a PDF. */
  doc: z.enum(Object.keys(ANIMAL_DOCS) as [keyof typeof ANIMAL_DOCS]).optional(),
  note: z.string().max(200).optional(),
  createdAt: z.string().max(40),
  /** Already in the Papelera when it was deleted before it could upload. */
  deletedAt: z.string().max(40).optional(),
  /** A photo, or a PDF for a Costos receipt (a factura electrónica). */
  mime: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]).default("image/jpeg"),
  /** At most ~3,5 MB of image. */
  base64: z.string().min(10).max(4_800_000),
});

export interface PhotoMeta {
  id: string; farmId: string; animalId?: string; eventId?: string; productId?: string; movementId?: string; doc?: string; note?: string;
  createdAt: string; mime: string;
  /** In the Papelera since then; gone after TRASH_DAYS days. */
  deletedAt?: string;
}

/** Who may send a photo of this kind to the Papelera, or bring it back: whoever can register events (receipts: money). */
const canTrash = (role: Parameters<typeof canWrite>[0], movementId: string | null) => (movementId ? canSeeMoney(role) : canWrite(role, "events"));

/**
 * Photos kept in the cloud per farm, by the owner's plan. This keeps one farm from filling the
 * storage. Older photos stay; only new uploads wait.
 */
export const PHOTO_QUOTA: Record<PlanId, number> = { gratis: 150, esencial: 1000, pro: 3000, empresarial: 10_000, gremio: 3000 };

export function photoRoutes(app: FastifyInstance, db: Db, store?: PhotoStore) {
  const perHour = fixedWindow(120, 3_600_000);

  app.post("/photos", { onRequest: [app.authenticate] }, async (req, reply) => {
    if (perHour.hit(req.user.sub)) return reply.code(429).send({ error: "Subiste muchas fotos en la última hora. Las demás se suben más tarde solas." });
    const body = Upload.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Foto no válida o muy grande" });
    const p = body.data;
    if (p.mime === "application/pdf" && !p.movementId && !(p.doc && p.animalId)) {
      return reply.code(400).send({ error: "Solo los recibos de Costos y los documentos de un animal pueden ser PDF" });
    }
    if (p.doc && (!p.animalId || p.eventId || p.productId || p.movementId)) return reply.code(400).send({ error: "Un documento va en la ficha de un animal" });
    const role = (await farmRoles(db, req.user.sub)).get(p.farmId);
    if (!role || !canWrite(role, p.movementId ? "movements" : "events")) return reply.code(403).send({ error: "No puedes subir fotos a esta finca" });
    const owner = await ownerOf(db, p.farmId);
    const plan = owner ? await planOf(db, owner) : undefined;
    const [count] = await db.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM photos WHERE farm_id = $1", [p.farmId]);
    const quota = PHOTO_QUOTA[plan?.id ?? "gratis"];
    if ((count?.n ?? 0) >= quota) {
      return reply.code(403).send({ error: `Esta finca llegó a ${quota} fotos en la nube, el tope del plan ${plan?.name ?? "Gratis"}. Las fotos siguen en el celular.` });
    }
    // The phone retries an upload whose answer got lost: a photo already here is not written again (nor over another's).
    const [known] = await db.query("SELECT 1 FROM photos WHERE id = $1", [p.id]);
    if (known) return { ok: true };
    const key = store ? photoKey(p.farmId, p.id) : null;
    if (store && key) {
      try {
        await store.put(key, Buffer.from(p.base64, "base64"), p.mime);
      } catch (err) {
        req.log.error({ err }, "La foto no se pudo guardar en el almacenamiento");
        return reply.code(503).send({ error: "No se pudo guardar la foto ahora. Sigue en el celular y se sube más tarde." });
      }
    }
    await db.query(
      `INSERT INTO photos (id, farm_id, animal_id, event_id, product_id, movement_id, doc, note, created_at, mime, data, uploaded_by, deleted_at, deleted_by, stored)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT (id) DO NOTHING`,
      [p.id, p.farmId, p.animalId ?? null, p.eventId ?? null, p.productId ?? null, p.movementId ?? null, p.doc ?? null, p.note ?? null, p.createdAt, p.mime,
        key ? null : p.base64, req.user.sub, p.deletedAt && !Number.isNaN(Date.parse(p.deletedAt)) ? new Date(p.deletedAt).toISOString() : null, p.deletedAt ? req.user.sub : null, key],
    );
    return { ok: true };
  });

  /** Photos of a farm (without the image) so a phone knows which ones to download. */
  app.get<{ Params: { farmId: string } }>("/farms/:farmId/photos", { onRequest: [app.authenticate] }, async (req, reply) => {
    const role = (await farmRoles(db, req.user.sub)).get(req.params.farmId);
    if (!role) return reply.code(403).send({ error: "No tienes acceso a esta finca" });
    // The Papelera empties itself: what waited TRASH_DAYS days is gone, and phones drop it when it's no longer listed.
    await db.query("DELETE FROM photos WHERE farm_id = $1 AND deleted_at < now() - make_interval(days => $2)", [req.params.farmId, TRASH_DAYS]);
    // Receipts show money: a cowhand never gets them, like the Costos movements themselves.
    const rows = await db.query<Record<string, string | null>>(
      `SELECT id, farm_id, animal_id, event_id, product_id, movement_id, doc, note, created_at, mime, deleted_at FROM photos
       WHERE farm_id = $1 ${canSeeMoney(role) ? "" : "AND movement_id IS NULL"} ORDER BY created_at`, [req.params.farmId],
    );
    const list: PhotoMeta[] = rows.map((r) => ({
      id: r.id!, farmId: r.farm_id!, animalId: r.animal_id ?? undefined, eventId: r.event_id ?? undefined, productId: r.product_id ?? undefined,
      movementId: r.movement_id ?? undefined, doc: r.doc ?? undefined,
      note: r.note ?? undefined, createdAt: r.created_at!, mime: r.mime ?? "image/jpeg",
      deletedAt: r.deleted_at ? new Date(r.deleted_at).toISOString() : undefined,
    }));
    return list;
  });

  app.get<{ Params: { id: string } }>("/photos/:id", { onRequest: [app.authenticate] }, async (req, reply) => {
    const [row] = await db.query<{ farm_id: string; movement_id: string | null; mime: string; data: string | null; stored: string | null }>(
      "SELECT farm_id, movement_id, mime, data, stored FROM photos WHERE id = $1", [req.params.id]);
    if (!row) return reply.code(404).send({ error: "Foto no encontrada" });
    const role = (await farmRoles(db, req.user.sub)).get(row.farm_id);
    if (!role || (row.movement_id && !canSeeMoney(role))) return reply.code(403).send({ error: "No tienes acceso a esta foto" });
    return { mime: row.mime, base64: await photoBase64(store, row) };
  });

  /** Papelera: sends a photo there (on every phone of the farm) or brings it back. Never erases on its own. */
  for (const [action, value] of [["trash", "now()"], ["restore", "NULL"]] as const) {
    app.post<{ Params: { id: string } }>(`/photos/:id/${action}`, { onRequest: [app.authenticate] }, async (req, reply) => {
      const [row] = await db.query<{ farm_id: string; movement_id: string | null; product_id: string | null }>(
        "SELECT farm_id, movement_id, product_id FROM photos WHERE id = $1", [req.params.id]);
      if (!row) return reply.code(404).send({ error: "Foto no encontrada" });
      const role = (await farmRoles(db, req.user.sub)).get(row.farm_id);
      if (!role || !canTrash(role, row.movement_id)) return reply.code(403).send({ error: "No puedes borrar fotos de esta finca" });
      if (row.product_id || row.movement_id) return reply.code(400).send({ error: "Las fotos del inventario y los recibos se cambian desde su ventana" });
      await db.query(`UPDATE photos SET deleted_at = ${value}, deleted_by = $2 WHERE id = $1`, [req.params.id, value === "NULL" ? null : req.user.sub]);
      return { ok: true };
    });
  }

  /** Empties the Papelera of a farm for good. Only the owner or an administrator. */
  app.delete<{ Params: { farmId: string } }>("/farms/:farmId/trash", { onRequest: [app.authenticate] }, async (req, reply) => {
    const role = (await farmRoles(db, req.user.sub)).get(req.params.farmId);
    if (!role || !canManageTeam(role)) return reply.code(403).send({ error: "Solo el dueño o un administrador pueden vaciar la papelera" });
    const gone = await db.query("DELETE FROM photos WHERE farm_id = $1 AND deleted_at IS NOT NULL RETURNING id", [req.params.farmId]);
    await sweepStorage(db, store);
    return { ok: true, deleted: gone.length };
  });
}
