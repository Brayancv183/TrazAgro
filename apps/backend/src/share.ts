import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { addDays, canManageTeam, fichaHtml, shortDate, todayDay, type Animal, type AnimalEvent, type Lot, type MilkRecord, type Product } from "@trazagro/shared";
import type { Db } from "./db";
import { farmRoles } from "./sync";

/** How long a shared link keeps working. */
export const SHARE_DAYS = 30;

const Body = z.object({ farmId: z.string().min(1).max(64), animalId: z.string().min(1).max(64) });

const page = (title: string, text: string) => `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · TrazAgro</title><style>body{font-family:Helvetica,Arial,sans-serif;background:#F7F5EF;color:#1F2A1F;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}
div{background:#fff;border-radius:20px;padding:28px;max-width:420px;text-align:center}h1{color:#1B5E20;margin:0 0 8px}</style></head>
<body><div><h1>${title}</h1><p>${text}</p></div></body></html>`;

/**
 * Read-only links to an animal's ficha. The owner or an admin creates one from the app (and can revoke them); whoever opens
 * the link sees the same page as the PDF, built from what the farm has synced. Links expire after SHARE_DAYS.
 */
export function shareRoutes(app: FastifyInstance, db: Db, publicUrl?: string) {
  app.post("/share/animal", { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = Body.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Faltan datos del animal" });
    const { farmId, animalId } = body.data;
    const role = (await farmRoles(db, req.user.sub)).get(farmId);
    // A link opens the ficha to anyone who has it: only those who run the farm hand those out.
    if (!role || !canManageTeam(role)) return reply.code(403).send({ error: "Solo el dueño o un administrador pueden crear enlaces de la finca" });
    const [animal] = await db.query("SELECT 1 FROM records WHERE table_name = 'animals' AND id = $1 AND farm_id = $2", [animalId, farmId]);
    if (!animal) return reply.code(404).send({ error: "Este animal todavía no está en la nube. Sincroniza y vuelve a intentar." });
    const token = randomBytes(18).toString("base64url");
    const expires = new Date(Date.now() + SHARE_DAYS * 86_400_000);
    await db.query("INSERT INTO share_links (token, farm_id, animal_id, created_by, expires_at) VALUES ($1, $2, $3, $4, $5)",
      [token, farmId, animalId, req.user.sub, expires.toISOString()]);
    const base = publicUrl ?? `${req.protocol}://${req.headers.host}`;
    return { url: `${base}/f/${token}`, expiresAt: expires.toISOString() };
  });

  /** Ends every link of an animal at once (sent to the wrong person, or the deal fell through). */
  app.delete("/share/animal", { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = Body.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Faltan datos del animal" });
    const { farmId, animalId } = body.data;
    const role = (await farmRoles(db, req.user.sub)).get(farmId);
    if (!role || !canManageTeam(role)) return reply.code(403).send({ error: "Solo el dueño o un administrador pueden anular enlaces" });
    const gone = await db.query("DELETE FROM share_links WHERE farm_id = $1 AND animal_id = $2 AND expires_at > now() RETURNING token", [farmId, animalId]);
    return { revoked: gone.length };
  });

  app.get<{ Params: { token: string } }>("/f/:token", async (req, reply) => {
    reply.type("text/html; charset=utf-8");
    // The token in the address is the key: search engines must not list it, and links on the page must not
    // send it to other sites (Referer). No other site may show the ficha inside a frame.
    reply.header("x-robots-tag", "noindex, nofollow").header("referrer-policy", "no-referrer")
      .header("x-frame-options", "DENY").header("x-content-type-options", "nosniff");
    const [link] = await db.query<{ farm_id: string; animal_id: string; expires_at: string | Date }>(
      "SELECT farm_id, animal_id, expires_at FROM share_links WHERE token = $1", [req.params.token],
    );
    if (!link) return reply.code(404).send(page("Enlace no encontrado", "Revisa que el enlace esté completo o pide uno nuevo."));
    const expires = new Date(link.expires_at);
    if (expires.getTime() < Date.now()) return reply.code(410).send(page("Este enlace venció", "Pídele a quien te lo envió que comparta la ficha otra vez."));

    const rows = await db.query<{ table_name: string; payload: Record<string, unknown> }>(
      `SELECT table_name, payload FROM records WHERE farm_id = $1 AND (
         (table_name = 'animals') OR (table_name IN ('farms', 'lots', 'products')) OR
         (table_name IN ('events', 'milk') AND payload->>'animalId' = $2))`,
      [link.farm_id, link.animal_id],
    );
    const of = <T>(t: string) => rows.filter((r) => r.table_name === t).map((r) => r.payload as T);
    const animals = of<Animal>("animals");
    const animal = animals.find((a) => a.id === link.animal_id);
    if (!animal) return reply.code(404).send(page("Animal no encontrado", "Puede que lo hayan borrado de la finca."));
    const today = todayDay();
    const mother = animal.motherId ? animals.find((a) => a.id === animal.motherId) : undefined;
    const milk = of<MilkRecord>("milk").filter((m) => !m.deleted && m.date > addDays(today, -7));
    const days = new Set(milk.map((m) => m.date)).size;
    reply.header("cache-control", "no-store");
    return fichaHtml({
      animal, events: of<AnimalEvent>("events"), products: of<Product>("products"), today,
      farmName: (of<{ name?: string }>("farms")[0]?.name) ?? undefined,
      lotName: of<Lot>("lots").find((l) => l.id === animal.lotId)?.name,
      motherLabel: mother ? `${mother.name ?? ""}${mother.tagVisual ? ` #${mother.tagVisual}` : ""}`.trim() : undefined,
      milkAvg: days ? milk.reduce((n, m) => n + m.liters, 0) / days : undefined,
      note: `Enlace de solo lectura · válido hasta el ${shortDate(expires.toISOString().slice(0, 10))}`,
    });
  });
}
