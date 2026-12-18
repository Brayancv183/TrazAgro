import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { CATALOG, OFFER_ICONS, OFFER_PLACES, QUOTED, todayDay, type AdminOffer, type Offer } from "@trazagro/shared";
import type { Db } from "./db";

/** An offer as the admin panel sends it. A product of the catalog OR a quoted item OR neither (reponer). */
export const OfferBody = z.object({
  id: z.string().regex(/^[a-z0-9-]{3,40}$/, "El código solo lleva minúsculas, números y guiones"),
  productId: z.enum(CATALOG.map((c) => c.id) as [string, ...string[]]).optional(),
  quoteId: z.enum(QUOTED.map((c) => c.id) as [string, ...string[]]).optional(),
  pct: z.number().int().min(0).max(90),
  title: z.string().trim().min(3).max(60),
  detail: z.string().trim().min(3).max(90),
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  where: z.array(z.enum(OFFER_PLACES)).max(OFFER_PLACES.length),
  action: z.string().trim().min(3).max(140),
  ask: z.string().trim().min(2).max(30),
  icon: z.enum(OFFER_ICONS),
  active: z.boolean().default(true),
}).refine((o) => !(o.productId && o.quoteId), "Una oferta va con un producto o con un insumo por cotizar, no con los dos")
  .refine((o) => !o.quoteId || o.pct === 0, "Los insumos por cotizar no tienen descuento en porcentaje: el asesor da el precio");

type Row = { id: string; data: Offer; active: boolean; position: number; updated_at: Date; updated_by: string | null };

export async function listOffers(db: Db): Promise<AdminOffer[]> {
  const rows = await db.query<Row>("SELECT id, data, active, position, updated_at, updated_by FROM offers ORDER BY position, id");
  return rows.map((r) => ({ ...r.data, id: r.id, active: r.active, position: r.position, updatedAt: new Date(r.updated_at).toISOString(), updatedBy: r.updated_by ?? undefined }));
}

/** What the app shows: active offers that haven't ended. Public (no session): offers are not private data. */
export function offerRoutes(app: FastifyInstance, db: Db) {
  app.get("/offers", async (_req, reply) => {
    const today = todayDay();
    const list: Offer[] = (await listOffers(db))
      .filter((o) => o.active && o.until >= today)
      .map(({ active: _a, position: _p, updatedAt: _u, updatedBy: _b, ...o }) => o);
    reply.header("cache-control", "public, max-age=300");
    return list;
  });
}
