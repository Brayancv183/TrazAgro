import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { canWrite } from "@trazagro/shared";
import type { Db } from "./db";
import { farmRoles } from "./sync";

/**
 * Photos backed up in the cloud. The phone uploads each photo once (base64) and other phones of the farm download the
 * ones they don't have. Kept in Postgres for the pilot; for many farms move the bytes to object storage (S3/R2).
 */
const Upload = z.object({
  id: z.string().min(1).max(64),
  farmId: z.string().min(1).max(64),
  animalId: z.string().max(64).optional(),
  eventId: z.string().max(64).optional(),
  productId: z.string().max(64).optional(),
  note: z.string().max(200).optional(),
  createdAt: z.string().max(40),
  mime: z.string().max(40).default("image/jpeg"),
  /** At most ~3,5 MB of image. */
  base64: z.string().min(10).max(4_800_000),
});

export interface PhotoMeta { id: string; farmId: string; animalId?: string; eventId?: string; productId?: string; note?: string; createdAt: string; mime: string }

export function photoRoutes(app: FastifyInstance, db: Db) {
  app.post("/photos", { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = Upload.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Foto no válida o muy grande" });
    const p = body.data;
    const role = (await farmRoles(db, req.user.sub)).get(p.farmId);
    if (!role || !canWrite(role, "events")) return reply.code(403).send({ error: "No puedes subir fotos a esta finca" });
    await db.query(
      `INSERT INTO photos (id, farm_id, animal_id, event_id, product_id, note, created_at, mime, data, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
      [p.id, p.farmId, p.animalId ?? null, p.eventId ?? null, p.productId ?? null, p.note ?? null, p.createdAt, p.mime, p.base64, req.user.sub],
    );
    return { ok: true };
  });

  /** Photos of a farm (without the image) so a phone knows which ones to download. */
  app.get<{ Params: { farmId: string } }>("/farms/:farmId/photos", { onRequest: [app.authenticate] }, async (req, reply) => {
    if (!(await farmRoles(db, req.user.sub)).has(req.params.farmId)) return reply.code(403).send({ error: "No tienes acceso a esta finca" });
    const rows = await db.query<Record<string, string | null>>(
      "SELECT id, farm_id, animal_id, event_id, product_id, note, created_at, mime FROM photos WHERE farm_id = $1 ORDER BY created_at", [req.params.farmId],
    );
    const list: PhotoMeta[] = rows.map((r) => ({
      id: r.id!, farmId: r.farm_id!, animalId: r.animal_id ?? undefined, eventId: r.event_id ?? undefined, productId: r.product_id ?? undefined,
      note: r.note ?? undefined, createdAt: r.created_at!, mime: r.mime ?? "image/jpeg",
    }));
    return list;
  });

  app.get<{ Params: { id: string } }>("/photos/:id", { onRequest: [app.authenticate] }, async (req, reply) => {
    const [row] = await db.query<{ farm_id: string; mime: string; data: string }>("SELECT farm_id, mime, data FROM photos WHERE id = $1", [req.params.id]);
    if (!row) return reply.code(404).send({ error: "Foto no encontrada" });
    if (!(await farmRoles(db, req.user.sub)).has(row.farm_id)) return reply.code(403).send({ error: "No tienes acceso a esta foto" });
    return { mime: row.mime, base64: row.data };
  });
}
