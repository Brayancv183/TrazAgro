import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { normalizePhone } from "@trazagro/shared";
import type { Db } from "./db";

/** A veterinarian listed in "Veterinarios cerca". Shown to farmers only once TrazAgro verifies the license. */
export interface VetListing {
  id: string;
  name: string;
  license: string;
  phone: string;
  municipality: string;
  department: string;
  services: string[];
  verified: boolean;
  mine?: boolean;
}

const Register = z.object({
  name: z.string().trim().min(3).max(80),
  license: z.string().trim().min(3).max(40),
  phone: z.string().min(7).max(20),
  municipality: z.string().trim().min(2).max(60),
  department: z.string().trim().min(2).max(60),
  services: z.array(z.string().trim().min(2).max(40)).max(10).default([]),
});

type Row = { id: string; user_id: string; name: string; license: string; phone: string; municipality: string; department: string; services: string[]; verified: boolean };

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Marketplace of nearby veterinarians. A vet registers from the app with license and place; TrazAgro verifies the
 * license (tarjeta profesional, COMVEZCOL) before the listing is visible. Farmers see verified vets of their
 * municipality first, then of their department. Commission and in-app booking come with payments (phase 2).
 */
export function vetDirectoryRoutes(app: FastifyInstance, db: Db) {
  app.post("/vets", { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = Register.safeParse(req.body);
    const phone = body.success ? normalizePhone(body.data.phone) : undefined;
    if (!body.success || !phone) return reply.code(400).send({ error: "Revisa los datos: nombre, tarjeta profesional, celular y municipio." });
    const d = body.data;
    await db.query(
      `INSERT INTO vets (user_id, name, license, phone, municipality, department, services) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name, license = EXCLUDED.license, phone = EXCLUDED.phone,
         municipality = EXCLUDED.municipality, department = EXCLUDED.department, services = EXCLUDED.services,
         verified = CASE WHEN vets.license = EXCLUDED.license THEN vets.verified ELSE false END`,
      [req.user.sub, d.name, d.license, phone, d.municipality, d.department, JSON.stringify(d.services)],
    );
    return { ok: true };
  });

  app.get<{ Querystring: { municipality?: string; department?: string } }>("/vets", { onRequest: [app.authenticate] }, async (req) => {
    const rows = await db.query<Row>("SELECT id, user_id, name, license, phone, municipality, department, services, verified FROM vets WHERE verified OR user_id = $1", [req.user.sub]);
    const m = norm(req.query.municipality ?? "");
    const dep = norm(req.query.department ?? "");
    const rank = (r: Row) => (m && norm(r.municipality) === m ? 0 : dep && norm(r.department) === dep ? 1 : 2);
    const list: VetListing[] = rows
      .filter((r) => r.user_id === req.user.sub || rank(r) < 2 || (!m && !dep))
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
      .map((r) => ({
        id: r.id, name: r.name, license: r.license, phone: r.phone, municipality: r.municipality, department: r.department,
        services: Array.isArray(r.services) ? r.services : [], verified: r.verified, mine: r.user_id === req.user.sub || undefined,
      }));
    return list;
  });
}
