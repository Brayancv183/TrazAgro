import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { canManageTeam, normalizePhone, PLANS, ROLES, type FarmInvite, type FarmPlan, type Handover, type Member, type MyFarm, type MyInvite, type Person, type Role } from "@trazagro/shared";
import { consumeCode } from "./auth";
import type { Db } from "./db";
import { farmRoles } from "./sync";
import { activeAnimals, effective, farmPlan, ownerOf, planOf, planState, roomForFarm, startTrial } from "./plans";

const Invite = z.object({ phone: z.string().min(7).max(20), role: z.enum(ROLES as [Role, ...Role[]]), fullName: z.string().max(80).optional() });
const Handing = z.object({ phone: z.string().min(7).max(20), code: z.string().regex(/^\d{6}$/) });
const Accepting = z.object({ code: z.string().regex(/^\d{6}$/).optional() });
const Reads = z.object({ farms: z.record(z.string().max(64), z.array(z.string().max(120)).max(500)) });
const Name = z.object({ fullName: z.string().trim().min(2).max(80) });
/** Alerts read kept per person and farm. */
const MAX_READS = 500;
const TEAM_PLAN = "El plan Gratis es para trabajar solo. Para agregar personas a la finca, el dueño necesita el plan Esencial o uno mayor (o estar en la prueba gratis).";
const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

/** What belongs to a farm besides its records and photos: gone with it. */
export async function forgetFarmExtras(t: Db, farms: string[]) {
  for (const table of ["farm_people", "farm_invites", "farm_handovers", "alert_reads"]) await t.query(`DELETE FROM ${table} WHERE farm_id = ANY($1)`, [farms]);
}

const Change = z.object({ role: z.enum(ROLES as [Role, ...Role[]]) });

/** Who works on each farm and with which role. Only the owner and administrators manage the team. */
export function memberRoutes(app: FastifyInstance, db: Db, jwtSecret: string) {
  /** The account's plan as the server enforces it, so the phone shows the same limits. */
  app.get("/me/plan", { onRequest: [app.authenticate] }, async (req) => {
    const s = await planState(db, req.user.sub);
    return { ...s, effective: effective(s).id };
  });

  app.get("/me/farms", { onRequest: [app.authenticate] }, async (req) => {
    const res: MyFarm[] = [...(await farmRoles(db, req.user.sub))].map(([farmId, role]) => ({ farmId, role }));
    return res;
  });

  /** The owner's plan on each farm the person works on without owning it. */
  app.get("/me/farm-plans", { onRequest: [app.authenticate] }, async (req) => {
    const res: FarmPlan[] = [];
    for (const [farmId, role] of await farmRoles(db, req.user.sub)) {
      const p = role === "dueno" ? undefined : await farmPlan(db, farmId, role);
      if (p) res.push(p);
    }
    return res;
  });

  /** Who has written on each of the person's farms, also those who left the team: names for «quién anotó». */
  app.get("/me/people", { onRequest: [app.authenticate] }, async (req) => {
    const mine = [...(await farmRoles(db, req.user.sub)).keys()];
    const rows = await db.query<{ farm_id: string; id: string; full_name: string | null; phone: string }>(
      `SELECT p.farm_id, u.id, u.full_name, u.phone FROM
         (SELECT farm_id, user_id FROM farm_people WHERE farm_id = ANY($1) UNION SELECT farm_id, user_id FROM farm_members WHERE farm_id = ANY($1)) p
       JOIN users u ON u.id = p.user_id ORDER BY u.phone`, [mine]);
    const farms: Record<string, Person[]> = {};
    for (const r of rows) (farms[r.farm_id] ??= []).push({ id: r.id, name: r.full_name ?? r.phone.replace(/^\+57(\d{3})(\d{3})(\d{4})$/, "$1 $2 $3") });
    return { me: req.user.sub, farms };
  });

  /** The name the team sees. */
  app.patch("/me", { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = Name.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Escribe tu nombre" });
    await db.query("UPDATE users SET full_name = $2 WHERE id = $1", [req.user.sub, body.data.fullName]);
    return { ok: true, fullName: body.data.fullName };
  });

  /** Alerts read by this person: each phone sends its own and gets back the ones of all of them. */
  app.post("/me/reads", { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = Reads.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Datos no válidos" });
    const mine = await farmRoles(db, req.user.sub);
    const farms: Record<string, string[]> = {};
    for (const [farmId, ids] of Object.entries(body.data.farms)) {
      if (!mine.has(farmId)) continue;
      farms[farmId] = await db.tx(async (t) => {
        await t.query("INSERT INTO alert_reads (user_id, farm_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [req.user.sub, farmId]);
        const [row] = await t.query<{ ids: string[] }>("SELECT ids FROM alert_reads WHERE user_id = $1 AND farm_id = $2 FOR UPDATE", [req.user.sub, farmId]);
        const all = [...new Set([...(row?.ids ?? []), ...ids])].slice(-MAX_READS);
        if (all.length !== row?.ids.length || all.some((x, i) => x !== row.ids[i])) await t.query("UPDATE alert_reads SET ids = $3 WHERE user_id = $1 AND farm_id = $2", [req.user.sub, farmId, JSON.stringify(all)]);
        return all;
      });
    }
    return { farms };
  });

  /** Farms this account deleted, so its other phones drop them instead of uploading them again. */
  app.get("/me/farms/deleted", { onRequest: [app.authenticate] }, async (req) => {
    const rows = await db.query<{ farm_id: string }>("SELECT farm_id FROM deleted_farms WHERE owner = $1", [req.user.sub]);
    return rows.map((r) => r.farm_id);
  });

  /**
   * Deletes a farm from the cloud: its records, photos, links, team and pending sales. Only the owner. The team's phones
   * drop it on their next sync (the farm is no longer theirs); the owner's other phones learn it from /me/farms/deleted.
   */
  app.delete<{ Params: { farmId: string } }>("/farms/:farmId", { onRequest: [app.authenticate] }, async (req, reply) => {
    const farmId = req.params.farmId;
    if ((await farmRoles(db, req.user.sub)).get(farmId) !== "dueno") return reply.code(403).send({ error: "Solo el dueño puede eliminar la finca" });
    await db.tx(async (t) => {
      await t.query("DELETE FROM records WHERE farm_id = $1", [farmId]);
      await t.query("DELETE FROM photos WHERE farm_id = $1", [farmId]);
      await t.query("DELETE FROM share_links WHERE farm_id = $1", [farmId]);
      await t.query("DELETE FROM transfers WHERE from_farm = $1 AND status = 'pendiente'", [farmId]);
      await t.query("DELETE FROM farm_members WHERE farm_id = $1", [farmId]);
      await forgetFarmExtras(t, [farmId]);
      await t.query("INSERT INTO deleted_farms (farm_id, owner) VALUES ($1, $2) ON CONFLICT DO NOTHING", [farmId, req.user.sub]);
    });
    return { ok: true };
  });

  app.get<{ Params: { farmId: string } }>("/farms/:farmId/members", { onRequest: [app.authenticate] }, async (req, reply) => {
    if (!(await farmRoles(db, req.user.sub)).has(req.params.farmId)) return reply.code(403).send({ error: "No tienes acceso a esta finca" });
    const rows = await db.query<{ user_id: string; phone: string; full_name: string | null; role: Role }>(
      `SELECT m.user_id, u.phone, u.full_name, m.role FROM farm_members m JOIN users u ON u.id = m.user_id
       WHERE m.farm_id = $1 ORDER BY m.role = 'dueno' DESC, u.phone`, [req.params.farmId],
    );
    const res: Member[] = rows.map((r) => ({ userId: r.user_id, phone: r.phone, fullName: r.full_name ?? undefined, role: r.role }));
    return res;
  });

  app.post<{ Params: { farmId: string } }>("/farms/:farmId/members", { onRequest: [app.authenticate] }, async (req, reply) => {
    const me = (await farmRoles(db, req.user.sub)).get(req.params.farmId);
    if (!me || !canManageTeam(me)) return reply.code(403).send({ error: "Solo el dueño o un administrador pueden invitar" });
    const body = Invite.safeParse(req.body);
    const phone = body.success ? normalizePhone(body.data.phone) : undefined;
    if (!body.success || !phone) return reply.code(400).send({ error: "Escribe un celular colombiano válido" });
    if (body.data.role === "dueno") return reply.code(400).send({ error: "Cada finca tiene un solo dueño" });
    if (body.data.role === "administrador" && me !== "dueno") return reply.code(403).send({ error: "Solo el dueño nombra administradores" });
    // Working in a team is part of the paid plans (or their free trial). Otherwise several free accounts could share
    // their farms with each other and one person would run many farms for free.
    const owner = await ownerOf(db, req.params.farmId);
    const plan = owner ? await planOf(db, owner) : undefined;
    if (!plan || plan.id === "gratis") {
      return reply.code(402).send({ error: TEAM_PLAN, plan: "esencial" });
    }
    const [existing] = await db.query("SELECT 1 FROM farm_members m JOIN users u ON u.id = m.user_id WHERE m.farm_id = $1 AND u.phone = $2", [req.params.farmId, phone]);
    if (existing) return reply.code(409).send({ error: "Esa persona ya está en la finca" });
    // They join when they accept, the first time they enter with this phone. Inviting again corrects the role or the name.
    await db.query(
      `INSERT INTO farm_invites (farm_id, phone, full_name, role, invited_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (farm_id, phone) DO UPDATE SET full_name = EXCLUDED.full_name, role = EXCLUDED.role, invited_by = EXCLUDED.invited_by, created_at = now()`,
      [req.params.farmId, phone, body.data.fullName?.trim() || null, body.data.role, req.user.sub]);
    return { ok: true, pending: true };
  });

  /** Invited people who haven't answered. */
  app.get<{ Params: { farmId: string } }>("/farms/:farmId/invites", { onRequest: [app.authenticate] }, async (req, reply) => {
    const me = (await farmRoles(db, req.user.sub)).get(req.params.farmId);
    if (!me || !canManageTeam(me)) return reply.code(403).send({ error: "Solo el dueño o un administrador ven las invitaciones" });
    const rows = await db.query<{ id: string; phone: string; full_name: string | null; role: Role; created_at: Date }>(
      "SELECT id, phone, full_name, role, created_at FROM farm_invites WHERE farm_id = $1 ORDER BY created_at", [req.params.farmId]);
    return rows.map((r): FarmInvite => ({ id: r.id, phone: r.phone, fullName: r.full_name ?? undefined, role: r.role, createdAt: new Date(r.created_at).toISOString() }));
  });

  app.delete<{ Params: { farmId: string; id: string } }>("/farms/:farmId/invites/:id", { onRequest: [app.authenticate] }, async (req, reply) => {
    const me = (await farmRoles(db, req.user.sub)).get(req.params.farmId);
    if (!me || !canManageTeam(me)) return reply.code(403).send({ error: "Solo el dueño o un administrador cancelan invitaciones" });
    if (isId(req.params.id)) await db.query("DELETE FROM farm_invites WHERE id = $1 AND farm_id = $2", [req.params.id, req.params.farmId]);
    return { ok: true };
  });

  /** Leaves a farm that belongs to someone else. What the person wrote stays, with their name. */
  app.post<{ Params: { farmId: string } }>("/farms/:farmId/leave", { onRequest: [app.authenticate] }, async (req, reply) => {
    const role = (await farmRoles(db, req.user.sub)).get(req.params.farmId);
    if (!role) return { ok: true };
    if (role === "dueno") return reply.code(403).send({ error: "Eres el dueño: pásale la finca a otra persona o elimínala" });
    await db.query("DELETE FROM farm_members WHERE farm_id = $1 AND user_id = $2 AND role <> 'dueno'", [req.params.farmId, req.user.sub]);
    return { ok: true };
  });

  // ── Pasar la finca a otro dueño ──
  app.get<{ Params: { farmId: string } }>("/farms/:farmId/handover", { onRequest: [app.authenticate] }, async (req, reply) => {
    if ((await farmRoles(db, req.user.sub)).get(req.params.farmId) !== "dueno") return reply.code(403).send({ error: "Solo el dueño puede pasar la finca" });
    const [h] = await db.query<{ id: string; to_phone: string; created_at: Date }>("SELECT id, to_phone, created_at FROM farm_handovers WHERE farm_id = $1", [req.params.farmId]);
    return { handover: h ? ({ id: h.id, phone: h.to_phone, createdAt: new Date(h.created_at).toISOString() } satisfies Handover) : null };
  });

  /** The owner offers the farm, confirming with an SMS code of their own phone: nobody gives it away from a borrowed one. */
  app.post<{ Params: { farmId: string } }>("/farms/:farmId/handover", { onRequest: [app.authenticate] }, async (req, reply) => {
    if ((await farmRoles(db, req.user.sub)).get(req.params.farmId) !== "dueno") return reply.code(403).send({ error: "Solo el dueño puede pasar la finca" });
    const body = Handing.safeParse(req.body);
    const phone = body.success ? normalizePhone(body.data.phone) : undefined;
    if (!body.success || !phone) return reply.code(400).send({ error: "Revisa el celular y el código" });
    if (phone === req.user.phone) return reply.code(400).send({ error: "Ese es tu propio celular" });
    const bad = await consumeCode(db, jwtSecret, req.user.phone, body.data.code);
    if (bad) return reply.code(bad.status === 401 ? 400 : bad.status).send({ error: bad.error });
    await db.query(
      `INSERT INTO farm_handovers (farm_id, from_user, to_phone) VALUES ($1, $2, $3)
       ON CONFLICT (farm_id) DO UPDATE SET id = gen_random_uuid(), from_user = EXCLUDED.from_user, to_phone = EXCLUDED.to_phone, created_at = now()`,
      [req.params.farmId, req.user.sub, phone]);
    return { ok: true };
  });

  app.delete<{ Params: { farmId: string } }>("/farms/:farmId/handover", { onRequest: [app.authenticate] }, async (req, reply) => {
    if ((await farmRoles(db, req.user.sub)).get(req.params.farmId) !== "dueno") return reply.code(403).send({ error: "Solo el dueño puede pasar la finca" });
    await db.query("DELETE FROM farm_handovers WHERE farm_id = $1", [req.params.farmId]);
    return { ok: true };
  });

  // ── Lo que espera respuesta de esta persona ──
  app.get("/me/invites", { onRequest: [app.authenticate] }, async (req) => {
    const rows = await db.query<{ id: string; kind: MyInvite["kind"]; farm_id: string; farm_name: string | null; from_name: string | null; from_phone: string; role: Role; created_at: Date }>(
      `SELECT x.*, f.payload->>'name' AS farm_name, u.full_name AS from_name, u.phone AS from_phone FROM (
         SELECT id, 'equipo' AS kind, farm_id, invited_by AS by_id, role, created_at FROM farm_invites WHERE phone = $1
         UNION ALL SELECT id, 'dueno', farm_id, from_user, 'dueno', created_at FROM farm_handovers WHERE to_phone = $1) x
       JOIN users u ON u.id = x.by_id LEFT JOIN records f ON f.table_name = 'farms' AND f.id = x.farm_id ORDER BY x.created_at DESC`, [req.user.phone]);
    return rows.map((r): MyInvite => ({
      id: r.id, kind: r.kind, farmId: r.farm_id, farmName: r.farm_name ?? "Una finca", from: r.from_name ?? r.from_phone, role: r.role, createdAt: new Date(r.created_at).toISOString(),
    }));
  });

  app.post<{ Params: { id: string } }>("/me/invites/:id/reject", { onRequest: [app.authenticate] }, async (req) => {
    if (isId(req.params.id)) {
      await db.query("DELETE FROM farm_invites WHERE id = $1 AND phone = $2", [req.params.id, req.user.phone]);
      await db.query("DELETE FROM farm_handovers WHERE id = $1 AND to_phone = $2", [req.params.id, req.user.phone]);
    }
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/me/invites/:id/accept", { onRequest: [app.authenticate] }, async (req, reply) => {
    const gone = () => reply.code(404).send({ error: "Esa invitación ya no está. Pide que te la envíen otra vez." });
    if (!isId(req.params.id)) return gone();
    const [inv] = await db.query<{ farm_id: string; role: Role; full_name: string | null; invited_by: string }>(
      "SELECT farm_id, role, full_name, invited_by FROM farm_invites WHERE id = $1 AND phone = $2", [req.params.id, req.user.phone]);
    if (inv) {
      // Whoever invited may have left the farm since then, or no longer be able to give that role.
      const by = (await farmRoles(db, inv.invited_by)).get(inv.farm_id);
      if (!by || !canManageTeam(by) || (inv.role === "administrador" && by !== "dueno")) {
        await db.query("DELETE FROM farm_invites WHERE id = $1", [req.params.id]);
        return gone();
      }
      const owner = await ownerOf(db, inv.farm_id);
      if (!owner || (await planOf(db, owner)).id === "gratis") return reply.code(402).send({ error: "El plan de esa finca ya no permite más personas. Avísale al dueño." });
      await db.tx(async (t) => {
        await t.query("INSERT INTO farm_members (farm_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [inv.farm_id, req.user.sub, inv.role]);
        await t.query("UPDATE users SET full_name = COALESCE(full_name, $2) WHERE id = $1", [req.user.sub, inv.full_name]);
        await t.query("DELETE FROM farm_invites WHERE id = $1", [req.params.id]);
      });
      return { ok: true, farmId: inv.farm_id };
    }

    const [h] = await db.query<{ farm_id: string; from_user: string }>("SELECT farm_id, from_user FROM farm_handovers WHERE id = $1 AND to_phone = $2", [req.params.id, req.user.phone]);
    if (!h || (await ownerOf(db, h.farm_id)) !== h.from_user) return gone();
    const body = Accepting.safeParse(req.body ?? {});
    if (!body.success || !body.data.code) return reply.code(400).send({ error: "Escribe el código que te llegó por SMS" });
    // The farm counts on the new owner's plan from now on. Checked before using up the SMS code.
    const full = (await roomForFarm(db, req.user.sub)) ?? (await roomForHerd(req.user.sub, h.farm_id));
    if (full) return reply.code(403).send({ error: full });
    const bad = await consumeCode(db, jwtSecret, req.user.phone, body.data.code);
    if (bad) return reply.code(bad.status === 401 ? 400 : bad.status).send({ error: bad.error });
    const done = await db.tx(async (t) => {
      const [claimed] = await t.query("DELETE FROM farm_handovers WHERE id = $1 RETURNING id", [req.params.id]);
      const [old] = await t.query("UPDATE farm_members SET role = 'administrador' WHERE farm_id = $1 AND user_id = $2 AND role = 'dueno' RETURNING user_id", [h.farm_id, h.from_user]);
      if (!claimed || !old) throw new Error("La finca cambió mientras se recibía");
      await t.query("INSERT INTO farm_members (farm_id, user_id, role) VALUES ($1, $2, 'dueno') ON CONFLICT (farm_id, user_id) DO UPDATE SET role = 'dueno'", [h.farm_id, req.user.sub]);
      return true;
    }).catch((err) => { req.log.error({ err }, "No se pudo pasar la finca"); return false; });
    if (!done) return reply.code(409).send({ error: "No se pudo recibir la finca. Intenta de nuevo." });
    return { ok: true, farmId: h.farm_id };
  });

  /** Room for a whole herd in someone's plan. Passing the Gratis limit starts the one-time trial, as in the app. */
  async function roomForHerd(userId: string, farmId: string): Promise<string | undefined> {
    const [herd] = await db.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM records WHERE farm_id = $1 AND table_name = 'animals' AND COALESCE(payload->>'status', 'activo') = 'activo'", [farmId]);
    const total = (herd?.n ?? 0) + (await activeAnimals(db, userId));
    const plan = await planOf(db, userId);
    if (plan.animals === null || total <= plan.animals) return undefined;
    const next = plan.id === "gratis" ? PLANS.esencial : undefined;
    if (next && (next.animals === null || total <= next.animals) && (await startTrial(db, userId))) return undefined;
    return `Con esta finca tendrías ${total} animales activos y tu plan ${plan.name} permite ${plan.animals}. Cambia de plan para recibirla.`;
  }

  app.patch<{ Params: { farmId: string; userId: string } }>("/farms/:farmId/members/:userId", { onRequest: [app.authenticate] }, async (req, reply) => {
    const err = await guard(req.user.sub, req.params.farmId, req.params.userId);
    if (err) return reply.code(err.code).send({ error: err.error });
    const body = Change.safeParse(req.body);
    if (!body.success || body.data.role === "dueno") return reply.code(400).send({ error: "Rol no válido" });
    // Same rule as inviting: an administrator can't make more administrators (only the owner names them).
    if (body.data.role === "administrador" && (await farmRoles(db, req.user.sub)).get(req.params.farmId) !== "dueno") {
      return reply.code(403).send({ error: "Solo el dueño nombra administradores" });
    }
    await db.query("UPDATE farm_members SET role = $3 WHERE farm_id = $1 AND user_id = $2", [req.params.farmId, req.params.userId, body.data.role]);
    return { ok: true };
  });

  app.delete<{ Params: { farmId: string; userId: string } }>("/farms/:farmId/members/:userId", { onRequest: [app.authenticate] }, async (req, reply) => {
    const err = await guard(req.user.sub, req.params.farmId, req.params.userId);
    if (err) return reply.code(err.code).send({ error: err.error });
    await db.query("DELETE FROM farm_members WHERE farm_id = $1 AND user_id = $2", [req.params.farmId, req.params.userId]);
    return { ok: true };
  });

  /** Changing or removing someone: needs team rights, never touches the owner, admins only by the owner. */
  async function guard(me: string, farmId: string, target: string): Promise<{ code: number; error: string } | undefined> {
    const myRole = (await farmRoles(db, me)).get(farmId);
    if (!myRole || !canManageTeam(myRole)) return { code: 403, error: "Solo el dueño o un administrador manejan el equipo" };
    const [row] = await db.query<{ role: Role }>("SELECT role FROM farm_members WHERE farm_id = $1 AND user_id = $2", [farmId, target]);
    if (!row) return { code: 404, error: "Esa persona no está en la finca" };
    if (row.role === "dueno") return { code: 403, error: "Al dueño no se le puede cambiar ni quitar" };
    if (row.role === "administrador" && myRole !== "dueno") return { code: 403, error: "Solo el dueño cambia a un administrador" };
    return undefined;
  }
}
