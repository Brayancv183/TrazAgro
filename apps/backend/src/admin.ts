import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  addDays, ADMIN_PAGE, ADMIN_ROLES, adminCan, mondayOf, normalizePhone, ORDER_STATUSES, NOTE_KINDS, PLANS, SOURCES, STAGES, todayDay, trialInForce,
  type AdminArea, type AdminMe, type AdminOrder, type AdminRole, type Paged, type AdminStats, type AdminVet, type AuditEntry, type ClientDetail, type ClientFarm, type ClientRow, type Lead, type Note, type PlanId, type Source, type Stage,
} from "@trazagro/shared";
import { consumeCode } from "./auth";
import type { Db } from "./db";
import { listOffers, OfferBody } from "./offers";
import { toOrder, type OrderSql } from "./orders";
import { effective, type ServerPlan } from "./plans";
import { applySavedDays } from "./referrals";
import { fixedWindow } from "./rateLimit";
import { matchStep, newSecret, otpauthUri, seal, unseal } from "./totp";

/**
 * TrazAgro admin panel (apps/admin): clients and prospects (CRM), plans, VetConecta vets, offers and support cases.
 *
 * Who gets in: only the phones in ADMIN_PHONES, in two steps — the SMS code of the app, then the code of an
 * authenticator app (set up with a QR the first time). The session lasts 8 hours and is not an app session: app
 * routes refuse it and admin routes refuse app sessions. Removing a phone from ADMIN_PHONES shuts it out at once.
 * Each phone has a role (administrador, ventas or soporte): every route says which area it belongs to and the server
 * checks it, whatever the panel shows.
 *
 * What it shows: contact data, plan, counts and the CRM notes; never a farm's animals, events or money (Ley 1581,
 * data minimization). Every look at a client and every change is written to admin_audit with who and when.
 */
export const ADMIN_SESSION = "8h";

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Id = z.string().uuid();
const LoginBody = z.object({ phone: z.string().min(7).max(20), code: z.string().regex(/^\d{6}$/) });
const TotpBody = z.object({ ticket: z.string().min(10).max(2000), code: z.string().regex(/^\d{6}$/) });
const CrmBody = z.object({
  stage: z.enum(STAGES).nullable().optional(),
  source: z.enum(SOURCES).nullable().optional(),
  nextContact: Day.nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
});
const PlanBody = z.object({
  plan: z.enum(Object.keys(PLANS) as [PlanId, ...PlanId[]]),
  until: Day.nullable(),
  trial: z.object({ plan: z.enum(Object.keys(PLANS) as [PlanId, ...PlanId[]]), until: Day }).nullable().optional(),
});
const NoteBody = z.object({ kind: z.enum(NOTE_KINDS), text: z.string().trim().min(1).max(2000) });
const NoteEdit = z.object({ resolved: z.boolean().optional(), text: z.string().trim().min(1).max(2000).optional() });
const LeadBody = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().max(20).nullable().optional(),
  place: z.string().trim().max(80).nullable().optional(),
  source: z.enum(SOURCES).default("feria"),
  stage: z.enum(STAGES).default("prospecto"),
  animals: z.number().int().min(0).max(100_000).nullable().optional(),
  nextContact: Day.nullable().optional(),
});
const LeadBulk = z.object({ source: z.enum(SOURCES).default("feria"), rows: z.array(z.object({ name: z.string().trim().min(2).max(80), phone: z.string().max(20).optional(), place: z.string().trim().max(80).optional() })).min(1).max(500) });
const Review = z.object({ verified: z.boolean(), note: z.string().trim().max(300).optional() });

type SubRow = { user_id: string; plan: string; until: string | null; trial_plan: string | null; trial_until: string | null; trial_used: boolean };
const serverPlan = (r?: SubRow | null): ServerPlan => !r?.plan ? { plan: "gratis", trialUsed: false } : {
  plan: (PLANS[r.plan as PlanId] ? r.plan : "gratis") as PlanId, until: r.until ?? undefined, trialUsed: r.trial_used,
  trial: r.trial_plan && r.trial_until ? { plan: r.trial_plan as PlanId, until: r.trial_until } : undefined,
};

/** Stage when nobody set one: from the plan, and "en riesgo" when someone with a plan stops opening the app. */
export function autoStage(s: ServerPlan, lastSeen: string | undefined, today = todayDay()): Stage {
  const trial = !!trialInForce(s, today);
  const paying = !trial && effective(s, today).id !== "gratis";
  if ((trial || paying) && lastSeen && lastSeen.slice(0, 10) < addDays(today, -14)) return "en_riesgo";
  if (trial) return "en_prueba";
  if (paying) return "pagando";
  return "nuevo";
}

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : undefined);
const day = (d: Date | string | null | undefined) => (d ? (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10)) : undefined);

type ClientSql = {
  id: string; phone: string; full_name: string | null; created_at: Date; last_seen_at: Date | null;
  plan: string | null; until: string | null; trial_plan: string | null; trial_until: string | null; trial_used: boolean | null;
  stage: string | null; source: string | null; next_contact: string | null; tags: string[] | null;
  farms: number; animals: number; place: string | null; open_cases: number;
};

async function clientRows(db: Db, onlyId?: string): Promise<(ClientRow & { trialUsed: boolean })[]> {
  const rows = await db.query<ClientSql>(
    `SELECT u.id, u.phone, u.full_name, u.created_at, u.last_seen_at,
       s.plan, s.until::text, s.trial_plan, s.trial_until::text, s.trial_used,
       c.stage, c.source, c.next_contact::text, c.tags,
       (SELECT COUNT(*)::int FROM farm_members m WHERE m.user_id = u.id AND m.role = 'dueno') AS farms,
       (SELECT COUNT(*)::int FROM records r JOIN farm_members m ON m.farm_id = r.farm_id AND m.role = 'dueno'
          WHERE m.user_id = u.id AND r.table_name = 'animals' AND COALESCE(r.payload->>'status', 'activo') = 'activo') AS animals,
       (SELECT concat_ws(', ', NULLIF(f.payload->>'municipality', ''), NULLIF(f.payload->>'department', '')) FROM farm_members m
          JOIN records f ON f.table_name = 'farms' AND f.id = m.farm_id WHERE m.user_id = u.id ORDER BY m.role = 'dueno' DESC LIMIT 1) AS place,
       (SELECT COUNT(*)::int FROM crm_notes n WHERE n.user_id = u.id AND n.kind = 'soporte' AND n.resolved IS NOT TRUE) AS open_cases
     FROM users u LEFT JOIN subscriptions s ON s.user_id = u.id LEFT JOIN crm c ON c.user_id = u.id
     ${onlyId ? "WHERE u.id = $1" : ""} ORDER BY u.created_at DESC`, onlyId ? [onlyId] : []);
  const today = todayDay();
  return rows.map((r) => {
    const s = serverPlan(r.plan ? (r as unknown as SubRow) : null);
    const lastSeen = iso(r.last_seen_at);
    return {
      id: r.id, phone: r.phone, name: r.full_name ?? undefined, createdAt: iso(r.created_at)!, lastSeen,
      plan: s.plan, effective: effective(s, today).id, until: s.until, trialUntil: trialInForce(s, today)?.until,
      stage: (r.stage as Stage | null) ?? autoStage(s, lastSeen, today), source: (r.source as Source | null) ?? undefined,
      nextContact: r.next_contact ?? undefined, tags: Array.isArray(r.tags) ? r.tags : [],
      farms: r.farms, animals: r.animals, place: r.place || undefined, openCases: r.open_cases, trialUsed: !!r.trial_used,
    };
  });
}

type NoteSql = { id: string; kind: string; text: string; resolved: boolean | null; admin_phone: string; created_at: Date; user_id: string | null; lead_id: string | null; u_phone?: string | null; u_name?: string | null; l_name?: string | null; l_phone?: string | null };
const toNote = (r: NoteSql): Note => ({
  id: r.id, kind: r.kind as Note["kind"], text: r.text, resolved: r.resolved ?? undefined, by: r.admin_phone, createdAt: iso(r.created_at)!,
  client: r.user_id && r.u_phone ? { id: r.user_id, phone: r.u_phone, name: r.u_name ?? undefined } : undefined,
  lead: r.lead_id && r.l_name ? { id: r.lead_id, name: r.l_name, phone: r.l_phone ?? undefined } : undefined,
});
const NOTE_SELECT = `SELECT n.id, n.kind, n.text, n.resolved, n.admin_phone, n.created_at, n.user_id, n.lead_id,
  u.phone AS u_phone, u.full_name AS u_name, l.name AS l_name, l.phone AS l_phone
  FROM crm_notes n LEFT JOIN users u ON u.id = n.user_id LEFT JOIN leads l ON l.id = n.lead_id`;

type LeadSql = { id: string; name: string; phone: string | null; place: string | null; source: string; stage: string; animals: number | null; next_contact: string | null; created_at: Date; client_id: string | null };
const toLead = (r: LeadSql): Lead => ({
  id: r.id, name: r.name, phone: r.phone ?? undefined, place: r.place ?? undefined, source: r.source as Source, stage: r.stage as Stage,
  animals: r.animals ?? undefined, nextContact: r.next_contact ?? undefined, createdAt: iso(r.created_at)!, clientId: r.client_id ?? undefined,
});
const LEAD_SELECT = `SELECT l.id, l.name, l.phone, l.place, l.source, l.stage, l.animals, l.next_contact::text, l.created_at,
  (SELECT u.id FROM users u WHERE u.phone = l.phone) AS client_id FROM leads l`;

/** CSV cell: quoted, and a leading = + - @ neutralized so a spreadsheet never runs it as a formula. */
const cell = (v: unknown) => {
  let t = v === undefined || v === null ? "" : String(v);
  if (/^[=+\-@]/.test(t)) t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
};

export function adminRoutes(app: FastifyInstance, db: Db, jwtSecret: string, adminPhones: string[]) {
  const allowed = new Map<string, AdminRole>();
  for (const entry of adminPhones) {
    const [number = "", role = "administrador"] = entry.split(":").map((x) => x.trim());
    const phone = normalizePhone(number);
    // A role written wrong must not end up giving full access.
    if (phone && ADMIN_ROLES.includes(role as AdminRole)) allowed.set(phone, role as AdminRole);
    else app.log.error(`ADMIN_PHONES: no se entiende una de las entradas (rol «${role}»); ese número no entra al panel`);
  }
  const loginLimit = fixedWindow(20, 15 * 60_000);
  const totpLimit = fixedWindow(5, 15 * 60_000);

  const audit = (phone: string, ip: string, action: string, target?: string, detail?: unknown) =>
    db.query("INSERT INTO admin_audit (admin_phone, action, target, detail, ip) VALUES ($1, $2, $3, $4, $5)",
      [phone, action, target ?? null, detail === undefined ? null : JSON.stringify(detail), ip]);
  const log = (req: FastifyRequest, action: string, target?: string, detail?: unknown) => audit(req.user.phone, req.ip, action, target, detail);
  /** Looking at something is logged once per 10 minutes (reloads after each change would fill the log). */
  const logView = async (req: FastifyRequest, action: string, target?: string, detail?: unknown) => {
    const [seen] = await db.query(
      `SELECT 1 FROM admin_audit WHERE admin_phone = $1 AND action = $2 AND target IS NOT DISTINCT FROM $3 AND detail IS NOT DISTINCT FROM $4::jsonb
       AND at > now() - interval '10 minutes' LIMIT 1`, [req.user.phone, action, target ?? null, detail === undefined ? null : JSON.stringify(detail)]);
    if (!seen) await log(req, action, target, detail);
  };

  app.decorate("admin", async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      await req.jwtVerify();
    } catch {
      return reply.code(401).send({ error: "Entra de nuevo al panel" });
    }
    if (req.user.scope !== "admin" || !allowed.has(req.user.phone)) return reply.code(401).send({ error: "Entra de nuevo al panel" });
    const [a] = await db.query<{ token_version: number }>("SELECT token_version FROM admin_users WHERE phone = $1", [req.user.phone]);
    if (!a || a.token_version !== (req.user.v ?? 0)) return reply.code(401).send({ error: "Se cerró la sesión del panel. Entra de nuevo." });
  });
  const roleOf = (req: FastifyRequest) => allowed.get(req.user.phone)!;
  /** Any person of the panel. */
  const guard = { onRequest: [app.admin] };
  /** Only the roles with one of these areas. */
  const only = (...areas: AdminArea[]) => ({
    onRequest: [app.admin, async (req: FastifyRequest, reply: FastifyReply) => {
      if (!reply.sent && !areas.some((a) => adminCan(roleOf(req), a))) return reply.code(403).send({ error: "Tu rol en el panel no permite esto" });
    }],
  });
  const paged = <T,>(list: T[], page?: string): Paged<T> => {
    const p = Math.max(0, Number(page ?? 0) || 0);
    return { total: list.length, rows: list.slice(p * ADMIN_PAGE, (p + 1) * ADMIN_PAGE) };
  };

  // ── Entrar: código SMS y después el código de la app autenticadora ──────────────────────────────
  app.post("/admin/auth/verify", async (req, reply) => {
    const wait = loginLimit.hit(req.ip);
    if (wait) return reply.code(429).header("retry-after", String(wait)).send({ error: `Demasiados intentos. Intenta en ${Math.ceil(wait / 60)} minutos.` });
    const body = LoginBody.safeParse(req.body);
    const phone = body.success ? normalizePhone(body.data.phone) : undefined;
    if (!body.success || !phone) return reply.code(400).send({ error: "Datos no válidos" });
    const bad = await consumeCode(db, jwtSecret, phone, body.data.code);
    if (bad) return reply.code(bad.status).send({ error: bad.error });
    if (!allowed.has(phone)) {
      req.log.warn({ phone: `${phone.slice(0, 6)}…` }, "Intento de entrar al panel con un número sin acceso");
      return reply.code(403).send({ error: "Este número no tiene acceso al panel." });
    }
    await db.query("INSERT INTO admin_users (phone) VALUES ($1) ON CONFLICT (phone) DO NOTHING", [phone]);
    const [a] = await db.query<{ totp_on: boolean }>("SELECT totp_on FROM admin_users WHERE phone = $1", [phone]);
    const ticket = app.jwt.sign({ sub: phone, phone, scope: "admin-pending" }, { expiresIn: "5m" });
    if (a?.totp_on) return { ticket };
    // First time (or a key that was reset): a new key, active once its first code is right.
    const secret = newSecret();
    await db.query("UPDATE admin_users SET totp_secret = $2 WHERE phone = $1", [phone, seal(secret, jwtSecret)]);
    return { ticket, enroll: { secret, uri: otpauthUri(secret, phone) } };
  });

  app.post("/admin/auth/totp", async (req, reply) => {
    const body = TotpBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Escribe los 6 números de la app autenticadora" });
    let t: { phone: string; scope?: string };
    try {
      t = app.jwt.verify(body.data.ticket);
    } catch {
      return reply.code(401).send({ error: "Pasaron más de 5 minutos. Empieza de nuevo con el código SMS." });
    }
    if (t.scope !== "admin-pending" || !allowed.has(t.phone)) return reply.code(401).send({ error: "Empieza de nuevo con el código SMS." });
    const wait = totpLimit.hit(t.phone);
    if (wait) return reply.code(429).header("retry-after", String(wait)).send({ error: `Demasiados intentos. Intenta en ${Math.ceil(wait / 60)} minutos.` });
    const [a] = await db.query<{ totp_secret: string | null; totp_on: boolean; totp_last_step: string | number; token_version: number }>(
      "SELECT totp_secret, totp_on, totp_last_step, token_version FROM admin_users WHERE phone = $1", [t.phone]);
    if (!a?.totp_secret) return reply.code(401).send({ error: "Empieza de nuevo con el código SMS." });
    let secret: string;
    try {
      secret = unseal(a.totp_secret, jwtSecret);
    } catch {
      // The key is sealed with JWT_SECRET: if that changed, the stored key can't be read (no crash, a clear answer).
      req.log.error({ phone: `${t.phone.slice(0, 6)}…` }, "No se pudo leer la clave TOTP: ¿cambió JWT_SECRET?");
      return reply.code(409).send({ error: "La clave de tu app autenticadora ya no sirve (cambió la configuración del servidor). Hay que reiniciarla: ver «Si se pierde el celular» en PANEL_ADMIN.md." });
    }
    const step = matchStep(secret, body.data.code);
    // A code already used can't be used again (someone looking over the shoulder).
    if (step === undefined || step <= Number(a.totp_last_step)) return reply.code(401).send({ error: "Código incorrecto. Mira el código actual en la app autenticadora." });
    await db.query("UPDATE admin_users SET totp_on = true, totp_last_step = $2, last_login = now() WHERE phone = $1", [t.phone, step]);
    await audit(t.phone, req.ip, a.totp_on ? "entró al panel" : "activó la app autenticadora y entró al panel");
    return { token: app.jwt.sign({ sub: t.phone, phone: t.phone, scope: "admin", v: a.token_version }, { expiresIn: ADMIN_SESSION }) };
  });

  /** Ends every panel session of this admin (a computer left open, a lost laptop). */
  app.post("/admin/auth/logout", guard, async (req) => {
    await db.query("UPDATE admin_users SET token_version = token_version + 1 WHERE phone = $1", [req.user.phone]);
    await log(req, "cerró sus sesiones del panel");
    return { ok: true };
  });

  app.get("/admin/me", guard, async (req) => ({ phone: req.user.phone, role: roleOf(req) }) satisfies AdminMe);

  // ── Resumen ──────────────────────────────────────────────────────────────────────────────────
  app.get("/admin/stats", only("resumen"), async (req) => {
    const today = todayDay();
    const [u] = await db.query<{ users: number; new7: number; new30: number; active7: number; active30: number }>(
      `SELECT COUNT(*)::int AS users,
        COUNT(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS new7,
        COUNT(*) FILTER (WHERE created_at > now() - interval '30 days')::int AS new30,
        COUNT(*) FILTER (WHERE last_seen_at > now() - interval '7 days')::int AS active7,
        COUNT(*) FILTER (WHERE last_seen_at > now() - interval '30 days')::int AS active30 FROM users`);
    const one = async (sql: string) => (await db.query<{ n: number }>(sql))[0]?.n ?? 0;
    const subs = await db.query<SubRow>("SELECT s.user_id, s.plan, s.until::text, s.trial_plan, s.trial_until::text, s.trial_used FROM subscriptions s JOIN users u ON u.id = s.user_id");
    const plans = Object.fromEntries(Object.keys(PLANS).map((k) => [k, 0])) as Record<PlanId, number>;
    let trials = 0, mrr = 0;
    for (const r of subs) {
      const s = serverPlan(r);
      const now = effective(s, today);
      plans[now.id] += 1;
      if (trialInForce(s, today)) trials += 1;
      else mrr += now.month;
    }
    plans.gratis += (u?.users ?? 0) - subs.length;
    const days = await db.query<{ d: string }>("SELECT created_at::date::text AS d FROM users WHERE created_at > now() - interval '84 days'");
    const weeks: [string, number][] = [];
    for (let i = 11; i >= 0; i--) weeks.push([mondayOf(addDays(today, -7 * i)), 0]);
    for (const { d } of days) {
      const w = weeks.find(([m]) => m === mondayOf(d));
      if (w) w[1] += 1;
    }
    const res: AdminStats = {
      users: u?.users ?? 0, new7: u?.new7 ?? 0, new30: u?.new30 ?? 0, active7: u?.active7 ?? 0, active30: u?.active30 ?? 0,
      farms: await one("SELECT COUNT(DISTINCT farm_id)::int AS n FROM farm_members"),
      animals: await one("SELECT COUNT(*)::int AS n FROM records WHERE table_name = 'animals' AND COALESCE(payload->>'status', 'activo') = 'activo'"),
      plans, trials, mrr: roleOf(req) === "administrador" ? mrr : undefined,
      newOrders: await one("SELECT COUNT(*)::int AS n FROM orders WHERE status = 'nuevo'"),
      vetsPending: await one("SELECT COUNT(*)::int AS n FROM vets WHERE NOT verified AND reviewed_at IS NULL"),
      openCases: await one("SELECT COUNT(*)::int AS n FROM crm_notes WHERE kind = 'soporte' AND resolved IS NOT TRUE"),
      followUps: await one(`SELECT ((SELECT COUNT(*) FROM crm WHERE next_contact <= CURRENT_DATE)
        + (SELECT COUNT(*) FROM leads WHERE next_contact <= CURRENT_DATE AND stage <> 'perdido'))::int AS n`),
      leads: await one("SELECT COUNT(*)::int AS n FROM leads l WHERE stage <> 'perdido' AND NOT EXISTS (SELECT 1 FROM users u WHERE u.phone = l.phone)"),
      vetQuestions30: await one("SELECT COUNT(*)::int AS n FROM vet_questions WHERE asked_at > now() - interval '30 days'"),
      sms24: await one("SELECT COUNT(*)::int AS n FROM sms_log WHERE sent_at > now() - interval '24 hours'"),
      weekly: weeks,
    };
    return res;
  });

  /** People to call: clients and prospects whose next contact is today or earlier, then the next 7 days. */
  app.get("/admin/followups", only("seguimiento"), async () => {
    const clients = await db.query<{ id: string; phone: string; full_name: string | null; next_contact: string; stage: string | null }>(
      `SELECT u.id, u.phone, u.full_name, c.next_contact::text, c.stage FROM crm c JOIN users u ON u.id = c.user_id
       WHERE c.next_contact <= CURRENT_DATE + 7 ORDER BY c.next_contact`);
    const leads = await db.query<LeadSql>(`${LEAD_SELECT} WHERE l.next_contact <= CURRENT_DATE + 7 AND l.stage <> 'perdido' ORDER BY l.next_contact`);
    return [
      ...clients.map((c) => ({ type: "client" as const, id: c.id, name: c.full_name ?? undefined, phone: c.phone, nextContact: c.next_contact, stage: c.stage ?? undefined })),
      ...leads.map((l) => ({ type: "lead" as const, id: l.id, name: l.name, phone: l.phone ?? undefined, nextContact: l.next_contact!, stage: l.stage })),
    ].sort((a, b) => a.nextContact.localeCompare(b.nextContact));
  });

  // ── Clientes ─────────────────────────────────────────────────────────────────────────────────
  const filterClients = (rows: ClientRow[], q: { q?: string; stage?: string; plan?: string; sort?: string }) => {
    const needle = (q.q ?? "").trim().toLowerCase();
    const digits = needle.replace(/\D/g, "");
    const list = rows.filter((r) =>
      (!q.stage || r.stage === q.stage) && (!q.plan || r.effective === q.plan) &&
      (!needle || (r.name ?? "").toLowerCase().includes(needle) || (r.place ?? "").toLowerCase().includes(needle) || (digits.length >= 3 && r.phone.includes(digits))));
    if (q.sort === "animales") list.sort((a, b) => b.animals - a.animals);
    else if (q.sort === "actividad") list.sort((a, b) => (b.lastSeen ?? "").localeCompare(a.lastSeen ?? ""));
    else if (q.sort === "contacto") list.sort((a, b) => (a.nextContact ?? "9999").localeCompare(b.nextContact ?? "9999"));
    return list;
  };

  app.get<{ Querystring: { q?: string; stage?: string; plan?: string; sort?: string; page?: string } }>("/admin/clients", only("clientes"), async (req) => {
    const list = filterClients((await clientRows(db)).map(({ trialUsed: _t, ...r }) => r), req.query);
    await logView(req, "vio la lista de clientes", undefined, req.query.q ? { buscar: req.query.q } : undefined);
    return paged(list, req.query.page);
  });

  app.get<{ Querystring: { q?: string; stage?: string; plan?: string; sort?: string } }>("/admin/clients.csv", only("descargas"), async (req, reply) => {
    const list = filterClients(await clientRows(db), req.query);
    await log(req, "descargó la lista de clientes", undefined, { filas: list.length });
    const head = ["Nombre", "Celular", "Lugar", "Plan", "Plan hoy", "Etapa", "Origen", "Fincas", "Animales", "Próximo contacto", "Última vez", "Se registró"];
    const lines = list.map((r) => [r.name, r.phone, r.place, PLANS[r.plan].name, PLANS[r.effective].name, r.stage, r.source, r.farms, r.animals, r.nextContact, day(r.lastSeen), day(r.createdAt)].map(cell).join(","));
    return reply.type("text/csv; charset=utf-8").header("content-disposition", `attachment; filename="clientes-trazagro-${todayDay()}.csv"`)
      .send(`﻿${[head.map(cell).join(","), ...lines].join("\r\n")}`);
  });

  app.get<{ Params: { id: string } }>("/admin/clients/:id", only("clientes"), async (req, reply) => {
    if (!Id.safeParse(req.params.id).success) return reply.code(404).send({ error: "No existe ese cliente" });
    const [row] = await clientRows(db, req.params.id);
    if (!row) return reply.code(404).send({ error: "No existe ese cliente" });
    const farms = await db.query<{ farm_id: string; role: string; name: string | null; place: string | null; animals: number; members: number; last_sync: Date | null }>(
      `SELECT m.farm_id, m.role, f.payload->>'name' AS name,
         concat_ws(', ', NULLIF(f.payload->>'municipality', ''), NULLIF(f.payload->>'department', '')) AS place,
         (SELECT COUNT(*)::int FROM records a WHERE a.farm_id = m.farm_id AND a.table_name = 'animals' AND COALESCE(a.payload->>'status', 'activo') = 'activo') AS animals,
         (SELECT COUNT(*)::int FROM farm_members x WHERE x.farm_id = m.farm_id) AS members,
         (SELECT MAX(z.received_at) FROM records z WHERE z.farm_id = m.farm_id) AS last_sync
       FROM farm_members m LEFT JOIN records f ON f.table_name = 'farms' AND f.id = m.farm_id
       WHERE m.user_id = $1 ORDER BY m.role = 'dueno' DESC`, [row.id]);
    const notes = await db.query<NoteSql>(`${NOTE_SELECT} WHERE n.user_id = $1 ORDER BY n.created_at DESC LIMIT 200`, [row.id]);
    const [vet] = await db.query<{ id: string; name: string; verified: boolean }>("SELECT id, name, verified FROM vets WHERE user_id = $1", [row.id]);
    const [q] = await db.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM vet_questions WHERE user_id = $1 AND asked_at > now() - interval '30 days'", [row.id]);
    await logView(req, "vio la ficha de un cliente", row.id);
    const res: ClientDetail = {
      ...row,
      farmsList: farms.map((f): ClientFarm => ({ id: f.farm_id, name: f.name ?? "Finca sin nombre", place: f.place || undefined, role: f.role, animals: f.animals, members: f.members, lastSync: iso(f.last_sync) })),
      notes: notes.map(toNote), vet: vet ?? undefined, vetQuestions30: q?.n ?? 0,
    };
    return res;
  });

  const userExists = async (id: string) => Id.safeParse(id).success && !!(await db.query("SELECT 1 FROM users WHERE id = $1", [id]))[0];

  app.patch<{ Params: { id: string } }>("/admin/clients/:id/crm", only("seguimiento"), async (req, reply) => {
    const body = CrmBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Datos no válidos" });
    if (!(await userExists(req.params.id))) return reply.code(404).send({ error: "No existe ese cliente" });
    const [old] = await db.query<{ stage: string | null; source: string | null; next_contact: string | null; tags: string[] }>(
      "SELECT stage, source, next_contact::text, tags FROM crm WHERE user_id = $1", [req.params.id]);
    const d = body.data;
    const next = {
      stage: d.stage !== undefined ? d.stage : old?.stage ?? null,
      source: d.source !== undefined ? d.source : old?.source ?? null,
      nextContact: d.nextContact !== undefined ? d.nextContact : old?.next_contact ?? null,
      tags: d.tags ?? old?.tags ?? [],
    };
    await db.query(
      `INSERT INTO crm (user_id, stage, source, next_contact, tags, updated_at) VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (user_id) DO UPDATE SET stage = EXCLUDED.stage, source = EXCLUDED.source, next_contact = EXCLUDED.next_contact, tags = EXCLUDED.tags, updated_at = now()`,
      [req.params.id, next.stage, next.source, next.nextContact, JSON.stringify(next.tags)]);
    await log(req, "cambió el seguimiento de un cliente", req.params.id, d);
    return { ok: true };
  });

  /** Sets the plan by hand (payments by transfer or convenio, until Google Play billing exists). */
  app.patch<{ Params: { id: string } }>("/admin/clients/:id/plan", only("planes"), async (req, reply) => {
    const body = PlanBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Revisa el plan y la fecha" });
    if (!(await userExists(req.params.id))) return reply.code(404).send({ error: "No existe ese cliente" });
    const { plan, until, trial } = body.data;
    await db.query(
      `INSERT INTO subscriptions (user_id, plan, until, updated_at) VALUES ($1, $2, $3, now())
       ON CONFLICT (user_id) DO UPDATE SET plan = EXCLUDED.plan, until = EXCLUDED.until, updated_at = now()`, [req.params.id, plan, until]);
    if (trial !== undefined) {
      await db.query("UPDATE subscriptions SET trial_plan = $2, trial_until = $3, trial_used = trial_used OR $4 WHERE user_id = $1",
        [req.params.id, trial?.plan ?? null, trial?.until ?? null, !!trial]);
    }
    // A free month won by inviting while the plan had no end date: now there may be something to extend.
    await applySavedDays(db, req.params.id);
    await log(req, "cambió el plan de un cliente", req.params.id, body.data);
    return { ok: true };
  });

  /** Ends every session of the client's account (a stolen phone, at their request). */
  app.post<{ Params: { id: string } }>("/admin/clients/:id/logout", only("sesiones"), async (req, reply) => {
    if (!(await userExists(req.params.id))) return reply.code(404).send({ error: "No existe ese cliente" });
    await db.query("UPDATE users SET token_version = token_version + 1 WHERE id = $1", [req.params.id]);
    await log(req, "cerró las sesiones de un cliente", req.params.id);
    return { ok: true };
  });

  // ── Notas y casos de soporte ─────────────────────────────────────────────────────────────────
  const addNote = async (req: FastifyRequest, reply: FastifyReply, target: { user?: string; lead?: string }) => {
    const body = NoteBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Escribe la nota" });
    const [n] = await db.query<NoteSql>(
      `INSERT INTO crm_notes (user_id, lead_id, kind, text, resolved, admin_phone) VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, kind, text, resolved, admin_phone, created_at, user_id, lead_id`,
      [target.user ?? null, target.lead ?? null, body.data.kind, body.data.text, body.data.kind === "soporte" ? false : null, req.user.phone]);
    await log(req, body.data.kind === "soporte" ? "abrió un caso de soporte" : "escribió una nota", target.user ?? target.lead, { tipo: body.data.kind });
    return toNote(n!);
  };

  app.post<{ Params: { id: string } }>("/admin/clients/:id/notes", only("seguimiento"), async (req, reply) => {
    if (!(await userExists(req.params.id))) return reply.code(404).send({ error: "No existe ese cliente" });
    return addNote(req, reply, { user: req.params.id });
  });

  app.patch<{ Params: { id: string } }>("/admin/notes/:id", only("seguimiento"), async (req, reply) => {
    const body = NoteEdit.safeParse(req.body);
    if (!body.success || !Id.safeParse(req.params.id).success) return reply.code(400).send({ error: "Datos no válidos" });
    const [n] = await db.query<{ kind: string }>("SELECT kind FROM crm_notes WHERE id = $1", [req.params.id]);
    if (!n) return reply.code(404).send({ error: "No existe esa nota" });
    if (body.data.text) await db.query("UPDATE crm_notes SET text = $2 WHERE id = $1", [req.params.id, body.data.text]);
    if (body.data.resolved !== undefined && n.kind === "soporte") await db.query("UPDATE crm_notes SET resolved = $2 WHERE id = $1", [req.params.id, body.data.resolved]);
    await log(req, body.data.resolved ? "cerró un caso de soporte" : body.data.resolved === false ? "reabrió un caso de soporte" : "editó una nota", req.params.id);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/admin/notes/:id", only("seguimiento"), async (req, reply) => {
    if (!Id.safeParse(req.params.id).success) return reply.code(404).send({ error: "No existe esa nota" });
    const [n] = await db.query<{ admin_phone: string }>("SELECT admin_phone FROM crm_notes WHERE id = $1", [req.params.id]);
    if (n && n.admin_phone !== req.user.phone && roleOf(req) !== "administrador") return reply.code(403).send({ error: "Solo quien la escribió o un administrador borra esa nota" });
    await db.query("DELETE FROM crm_notes WHERE id = $1", [req.params.id]);
    await log(req, "borró una nota", req.params.id);
    return { ok: true };
  });

  app.get<{ Querystring: { status?: string; page?: string } }>("/admin/cases", only("soporte"), async (req) => {
    const open = req.query.status !== "todos";
    const where = `n.kind = 'soporte' ${open ? "AND n.resolved IS NOT TRUE" : ""}`;
    const [count] = await db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM crm_notes n WHERE ${where}`);
    const page = Math.max(0, Math.trunc(Number(req.query.page ?? 0)) || 0);
    const rows = await db.query<NoteSql>(`${NOTE_SELECT} WHERE ${where} ORDER BY n.resolved IS TRUE, n.created_at DESC LIMIT $1 OFFSET $2`, [ADMIN_PAGE, page * ADMIN_PAGE]);
    return { total: count?.n ?? 0, rows: rows.map(toNote) } satisfies Paged<Note>;
  });

  // ── Prospectos ───────────────────────────────────────────────────────────────────────────────
  const leadPhone = (p: string | null | undefined): string | null | false => (p ? normalizePhone(p) ?? false : null);

  app.get<{ Querystring: { q?: string; stage?: string; page?: string } }>("/admin/leads", only("prospectos"), async (req) => {
    const rows = (await db.query<LeadSql>(`${LEAD_SELECT} ORDER BY l.created_at DESC`)).map(toLead);
    const needle = (req.query.q ?? "").trim().toLowerCase();
    const digits = needle.replace(/\D/g, "");
    await logView(req, "vio la lista de prospectos");
    return paged(rows.filter((l) => (!req.query.stage || l.stage === req.query.stage) &&
      (!needle || l.name.toLowerCase().includes(needle) || (l.place ?? "").toLowerCase().includes(needle) || (digits.length >= 3 && (l.phone ?? "").includes(digits)))), req.query.page);
  });

  app.get<{ Params: { id: string } }>("/admin/leads/:id", only("prospectos"), async (req, reply) => {
    if (!Id.safeParse(req.params.id).success) return reply.code(404).send({ error: "No existe ese prospecto" });
    const [l] = await db.query<LeadSql>(`${LEAD_SELECT} WHERE l.id = $1`, [req.params.id]);
    if (!l) return reply.code(404).send({ error: "No existe ese prospecto" });
    const notes = await db.query<NoteSql>(`${NOTE_SELECT} WHERE n.lead_id = $1 ORDER BY n.created_at DESC`, [l.id]);
    await logView(req, "vio un prospecto", l.id);
    return { ...toLead(l), notes: notes.map(toNote) } satisfies Lead;
  });

  app.post("/admin/leads", only("prospectos"), async (req, reply) => {
    const body = LeadBody.safeParse(req.body);
    const phone = body.success ? leadPhone(body.data.phone) : false;
    if (!body.success || phone === false) return reply.code(400).send({ error: body.success ? "El celular no es válido" : "Revisa el nombre y los datos" });
    const d = body.data;
    const [l] = await db.query<{ id: string }>(
      "INSERT INTO leads (name, phone, place, source, stage, animals, next_contact) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
      [d.name, phone, d.place ?? null, d.source, d.stage, d.animals ?? null, d.nextContact ?? null]);
    await log(req, "agregó un prospecto", l!.id);
    return { id: l!.id };
  });

  /** A list pasted from the feria sheet: one prospect per row; numbers already listed are skipped. */
  app.post("/admin/leads/bulk", only("prospectos"), async (req, reply) => {
    const body = LeadBulk.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Cada fila necesita al menos un nombre" });
    let added = 0, skipped = 0;
    for (const r of body.data.rows) {
      const phone = r.phone ? normalizePhone(r.phone) : null;
      if (r.phone && !phone) { skipped += 1; continue; }
      if (phone && (await db.query("SELECT 1 FROM leads WHERE phone = $1", [phone]))[0]) { skipped += 1; continue; }
      await db.query("INSERT INTO leads (name, phone, place, source) VALUES ($1, $2, $3, $4)", [r.name, phone, r.place || null, body.data.source]);
      added += 1;
    }
    await log(req, "pegó una lista de prospectos", undefined, { agregados: added, omitidos: skipped });
    return { added, skipped };
  });

  app.patch<{ Params: { id: string } }>("/admin/leads/:id", only("prospectos"), async (req, reply) => {
    if (!Id.safeParse(req.params.id).success) return reply.code(404).send({ error: "No existe ese prospecto" });
    const body = LeadBody.partial().safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Datos no válidos" });
    const [old] = await db.query<LeadSql>(`${LEAD_SELECT} WHERE l.id = $1`, [req.params.id]);
    if (!old) return reply.code(404).send({ error: "No existe ese prospecto" });
    const d = body.data;
    const phone = d.phone !== undefined ? leadPhone(d.phone) : old.phone;
    if (phone === false) return reply.code(400).send({ error: "El celular no es válido" });
    await db.query(
      `UPDATE leads SET name = $2, phone = $3, place = $4, source = $5, stage = $6, animals = $7, next_contact = $8, updated_at = now() WHERE id = $1`,
      [old.id, d.name ?? old.name, phone, d.place !== undefined ? d.place : old.place, d.source ?? old.source, d.stage ?? old.stage,
        d.animals !== undefined ? d.animals : old.animals, d.nextContact !== undefined ? d.nextContact : old.next_contact]);
    await log(req, "cambió un prospecto", old.id, d);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/admin/leads/:id", only("prospectos"), async (req, reply) => {
    if (!Id.safeParse(req.params.id).success) return reply.code(404).send({ error: "No existe ese prospecto" });
    await db.query("DELETE FROM leads WHERE id = $1", [req.params.id]);
    await log(req, "borró un prospecto", req.params.id);
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/admin/leads/:id/notes", only("prospectos"), async (req, reply) => {
    if (!Id.safeParse(req.params.id).success || !(await db.query("SELECT 1 FROM leads WHERE id = $1", [req.params.id]))[0]) {
      return reply.code(404).send({ error: "No existe ese prospecto" });
    }
    return addNote(req, reply, { lead: req.params.id });
  });

  // ── Veterinarios de VetConecta ───────────────────────────────────────────────────────────────
  app.get<{ Querystring: { status?: string; page?: string } }>("/admin/vets", only("veterinarios"), async (req) => {
    const rows = await db.query<{ id: string; name: string; license: string; phone: string; municipality: string; department: string; services: string[]; verified: boolean; reviewed_at: Date | null; review_note: string | null; created_at: Date; user_phone: string }>(
      `SELECT v.id, v.name, v.license, v.phone, v.municipality, v.department, v.services, v.verified, v.reviewed_at, v.review_note, v.created_at, u.phone AS user_phone
       FROM vets v JOIN users u ON u.id = v.user_id ORDER BY v.verified, v.reviewed_at IS NOT NULL, v.created_at DESC`);
    const status = req.query.status ?? "pendientes";
    await logView(req, "vio los veterinarios");
    return paged(rows
      .filter((v) => status === "todos" || (status === "pendientes" ? !v.verified && !v.reviewed_at : status === "verificados" ? v.verified : !v.verified && !!v.reviewed_at))
      .map((v): AdminVet => ({
        id: v.id, name: v.name, license: v.license, phone: v.phone, place: `${v.municipality}, ${v.department}`, services: Array.isArray(v.services) ? v.services : [],
        verified: v.verified, reviewedAt: iso(v.reviewed_at), reviewNote: v.review_note ?? undefined, createdAt: iso(v.created_at)!, userPhone: v.user_phone,
      })), req.query.page);
  });

  /** Approve after checking the tarjeta profesional (COMVEZCOL), or turn it down with the reason. */
  app.post<{ Params: { id: string } }>("/admin/vets/:id/review", only("veterinarios"), async (req, reply) => {
    const body = Review.safeParse(req.body);
    if (!body.success || !Id.safeParse(req.params.id).success) return reply.code(400).send({ error: "Datos no válidos" });
    const [v] = await db.query<{ id: string }>("UPDATE vets SET verified = $2, reviewed_at = now(), review_note = $3 WHERE id = $1 RETURNING id",
      [req.params.id, body.data.verified, body.data.note ?? null]);
    if (!v) return reply.code(404).send({ error: "No existe ese veterinario" });
    await log(req, body.data.verified ? "verificó un veterinario" : "rechazó un veterinario", v.id, body.data.note ? { motivo: body.data.note } : undefined);
    return { ok: true };
  });

  // ── Pedidos de la Tienda ──
  app.get<{ Querystring: { status?: string; q?: string; page?: string } }>("/admin/orders", only("pedidos"), async (req) => {
    const status = ORDER_STATUSES.find((x) => x === req.query.status) ?? null;
    const needle = (req.query.q ?? "").trim().toLowerCase();
    const digits = needle.replace(/\D/g, "");
    const page = Math.max(0, Math.trunc(Number(req.query.page ?? 0)) || 0);
    // strpos instead of LIKE: a "%" written in the search is just a character.
    const from = `FROM orders o JOIN users u ON u.id = o.user_id
      WHERE ($1::text IS NULL OR o.status = $1) AND ($2 = '' OR strpos(lower(concat_ws(' ', u.full_name, o.farm_name, o.place)), $2) > 0 OR ($3 <> '' AND strpos(u.phone, $3) > 0))`;
    const params = [status, needle, digits.length >= 3 ? digits : ""];
    const [count] = await db.query<{ n: number }>(`SELECT COUNT(*)::int AS n ${from}`, params);
    const rows = await db.query<OrderSql & { phone: string; full_name: string | null }>(
      `SELECT o.*, u.phone, u.full_name ${from} ORDER BY o.created_at DESC LIMIT $4 OFFSET $5`, [...params, ADMIN_PAGE, page * ADMIN_PAGE]);
    await logView(req, "vio los pedidos");
    return {
      total: count?.n ?? 0,
      rows: rows.map((r): AdminOrder => ({ ...toOrder(r), phone: r.phone, name: r.full_name ?? undefined, clientId: r.user_id, farmName: r.farm_name ?? undefined, place: r.place ?? undefined })),
    } satisfies Paged<AdminOrder>;
  });

  app.patch<{ Params: { id: string } }>("/admin/orders/:id", only("pedidos"), async (req, reply) => {
    const body = z.object({ status: z.enum(ORDER_STATUSES).optional(), note: z.string().trim().max(300).optional() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Datos no válidos" });
    const [o] = await db.query<{ id: string }>(
      "UPDATE orders SET status = COALESCE($2, status), note = CASE WHEN $3::text IS NULL THEN note ELSE NULLIF($3, '') END, updated_at = now() WHERE id = $1 RETURNING id",
      [req.params.id, body.data.status ?? null, body.data.note ?? null]);
    if (!o) return reply.code(404).send({ error: "No existe ese pedido" });
    await log(req, "cambió un pedido", o.id, body.data);
    return { ok: true };
  });

  // ── Ofertas de la app ────────────────────────────────────────────────────────────────────────
  app.get("/admin/offers", only("ofertas"), async () => listOffers(db));

  /** Creates or replaces an offer: the app picks it up the next time it opens with signal. */
  app.post("/admin/offers", only("ofertas"), async (req, reply) => {
    const body = OfferBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? "Revisa la oferta" });
    const { active, ...offer } = body.data;
    const [pos] = await db.query<{ n: number }>("SELECT COALESCE(MAX(position) + 1, 0)::int AS n FROM offers");
    await db.query(
      `INSERT INTO offers (id, data, active, position, updated_at, updated_by) VALUES ($1, $2, $3, $4, now(), $5)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, active = EXCLUDED.active, updated_at = now(), updated_by = EXCLUDED.updated_by`,
      [offer.id, JSON.stringify(offer), active, pos?.n ?? 0, req.user.phone]);
    await log(req, "publicó una oferta", offer.id, { titulo: offer.title, hasta: offer.until, activa: active });
    return { ok: true };
  });

  app.post("/admin/offers/order", only("ofertas"), async (req, reply) => {
    const body = z.object({ ids: z.array(z.string().max(40)).max(100) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Datos no válidos" });
    for (const [i, id] of body.data.ids.entries()) await db.query("UPDATE offers SET position = $2 WHERE id = $1", [id, i]);
    await log(req, "cambió el orden de las ofertas");
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/admin/offers/:id", only("ofertas"), async (req) => {
    await db.query("DELETE FROM offers WHERE id = $1", [req.params.id]);
    await log(req, "borró una oferta", req.params.id);
    return { ok: true };
  });

  // ── Registro de acciones ─────────────────────────────────────────────────────────────────────
  app.get<{ Querystring: { before?: string } }>("/admin/audit", only("registro"), async (req) => {
    const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
    const rows = await db.query<{ id: string | number; admin_phone: string; action: string; target: string | null; detail: unknown; at: Date }>(
      "SELECT id, admin_phone, action, target, detail, at FROM admin_audit WHERE id < $1 ORDER BY id DESC LIMIT 100", [before]);
    return rows.map((r): AuditEntry => ({ id: Number(r.id), admin: r.admin_phone, action: r.action, target: r.target ?? undefined, detail: r.detail ?? undefined, at: iso(r.at)! }));
  });
}
