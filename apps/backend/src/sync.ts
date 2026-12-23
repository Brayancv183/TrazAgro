import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { canManageTeam, canSeeMoney, canWrite, isNewer, ROLE_LABEL, SIGNED_TABLES, SYNC_TABLES, TABLES_SINCE_V2, type PullResponse, type PushResponse, type Role, type SyncChange } from "@trazagro/shared";
import type { Db } from "./db";
import { roomForAnimal, roomForFarm } from "./plans";
import { rewardReferral } from "./referrals";
import { badRecord } from "./records";

const PAGE = 500;

const Change = z.object({
  table: z.enum(SYNC_TABLES),
  id: z.string().min(1).max(64),
  payload: z.record(z.unknown()),
});
const PushBody = z.object({ changes: z.array(Change).max(1000) });
const PullQuery = z.object({ since: z.coerce.number().int().min(0).default(0), v: z.coerce.number().int().min(1).default(1) });

/** The user's farms with their role in each. */
export async function farmRoles(db: Db, userId: string): Promise<Map<string, Role>> {
  const rows = await db.query<{ farm_id: string; role: Role }>("SELECT farm_id, role FROM farm_members WHERE user_id = $1", [userId]);
  return new Map(rows.map((r) => [r.farm_id, r.role]));
}

/** Same content apart from the save time (the same edit sent twice is not a conflict). */
function sameContent(a: Record<string, unknown>, b: Record<string, unknown>) {
  const strip = (p: Record<string, unknown>) => JSON.stringify(Object.keys(p).filter((k) => k !== "updatedAt" && p[k] !== undefined && p[k] !== null).sort().map((k) => [k, p[k]]));
  return strip(a) === strip(b);
}

/**
 * One writer of `records` at a time, until its transaction ends. Every record takes the next `seq` and phones download
 * «everything after the last seq I saw»: if two uploads ran together, a phone could see the higher numbers first and
 * skip the lower ones forever. Call it first in every transaction that writes records.
 */
export async function lockRecords(t: Db) {
  await t.query("SELECT pg_advisory_xact_lock(720241)");
}

type Applied = string | undefined | { conflict: Record<string, unknown> };

/**
 * Who wrote the record: the account that sends it the first time, whatever the phone says, and it never changes with a
 * correction. Only the owner, whose phone can upload the whole farm again, keeps the authors that phone had.
 */
async function sign(db: Db, userId: string, role: Role, farmId: string, payload: Record<string, unknown>, existing?: Record<string, unknown>) {
  const { createdBy: given, ...rest } = payload;
  const kept = role === "dueno" && typeof given === "string" && /^[0-9a-f-]{36}$/i.test(given) ? given : userId;
  const author = existing ? existing.createdBy : kept;
  if (typeof author !== "string") return rest;
  if (!existing) await db.query("INSERT INTO farm_people (farm_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [farmId, author]);
  return { ...rest, createdBy: author };
}

/** A reminder is of whoever wrote it. The ones for the team can also be changed by those who manage it. */
function noteProblem(userId: string, role: Role, payload: Record<string, unknown>, existing?: Record<string, unknown>): string | undefined {
  if (payload.shared && role === "solo_ver") return "Tu rol no permite poner recordatorios para el equipo";
  if (existing && existing.createdBy !== userId && !(existing.shared && canManageTeam(role))) return "Ese recordatorio es de otra persona";
  return undefined;
}

/**
 * Applies one change. Returns a rejection reason, undefined when stored or already present, or the server's copy when
 * someone else had already saved a newer, different version (the newer one wins and the phone shows what happened).
 */
async function apply(db: Db, userId: string, mine: Map<string, Role>, c: SyncChange, origin: string | null): Promise<Applied> {
  if (c.payload.id !== c.id) return "El id no coincide con el registro";
  const bad = badRecord(c.table, c.payload);
  if (bad) return bad;
  const farmId = c.table === "farms" ? c.id : String(c.payload.farmId ?? "");
  if (!farmId) return "Falta farmId";

  const [existing] = await db.query<{ payload: Record<string, unknown>; farm_id: string }>(
    "SELECT payload, farm_id FROM records WHERE table_name = $1 AND id = $2", [c.table, c.id],
  );

  if (c.table === "farms" && !existing) {
    const [gone] = await db.query("SELECT 1 FROM deleted_farms WHERE farm_id = $1", [farmId]);
    if (gone) return "Esta finca se eliminó; no se vuelve a subir";
    // Whoever creates a farm owns it, if their plan has room for one more.
    const full = await roomForFarm(db, userId);
    if (full) return full;
    await db.query("INSERT INTO farm_members (farm_id, user_id, role) VALUES ($1, $2, 'dueno') ON CONFLICT DO NOTHING", [farmId, userId]);
    mine.set(farmId, "dueno");
  }
  const role = mine.get(farmId);
  if (!role) return "No tienes acceso a esta finca";
  if (!canWrite(role, c.table)) return `Tu rol (${ROLE_LABEL[role]}) no permite este cambio`;
  if (existing && existing.farm_id !== farmId) return "El registro pertenece a otra finca";
  const note = c.table === "notes" ? noteProblem(userId, role, c.payload, existing?.payload) : undefined;
  if (note) return note;
  const payload = SIGNED_TABLES.includes(c.table) ? await sign(db, userId, role, farmId, c.payload, existing?.payload) : c.payload;

  // A new active animal counts against the owner's plan (existing data is never locked).
  if (c.table === "animals" && (c.payload.status ?? "activo") === "activo" && (!existing || (existing.payload.status ?? "activo") !== "activo")) {
    const full = await roomForAnimal(db, farmId);
    if (full) return full;
  }
  if (existing && !isNewer(payload, existing.payload)) return sameContent(payload, existing.payload) ? undefined : { conflict: existing.payload };
  await db.query(
    `INSERT INTO records (table_name, id, farm_id, payload, origin) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (table_name, id) DO UPDATE SET payload = EXCLUDED.payload, origin = EXCLUDED.origin, seq = nextval('change_seq'), received_at = now()`,
    [c.table, c.id, farmId, JSON.stringify(payload), origin],
  );
  return undefined;
}

/** The phone's install id (header x-device-id), used to avoid sending a phone its own changes back. */
function deviceOf(headers: Record<string, unknown>): string | null {
  const v = headers["x-device-id"];
  return typeof v === "string" && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : null;
}

/** The milk price travels in the farm's record; the roles that don't see the money get it without that. */
function hidePrice(r: { table_name: string; id: string; payload: Record<string, unknown> }, noMoney: string[]) {
  if (r.table_name !== "farms" || !noMoney.includes(r.id)) return r.payload;
  const { milkPrice: _p, milkAutoFrom: _a, ...rest } = r.payload;
  return rest;
}

export function syncRoutes(app: FastifyInstance, db: Db) {
  app.post("/sync/push", { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = PushBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Cambios no válidos" });
    const userId = req.user.sub;
    const res: PushResponse = { accepted: [], rejected: [] };
    await db.tx(async (t) => {
      await lockRecords(t);
      const mine = await farmRoles(t, userId);
      // Farms first so their lots, animals and events in the same batch are allowed.
      const ordered = [...body.data.changes].sort((a, b) => SYNC_TABLES.indexOf(a.table) - SYNC_TABLES.indexOf(b.table));
      for (const c of ordered) {
        const out = await apply(t, userId, mine, c as SyncChange, deviceOf(req.headers));
        if (typeof out === "string") res.rejected.push({ id: c.id, reason: out });
        else {
          res.accepted.push(c.id);
          if (out) (res.conflicts ??= []).push({ table: c.table, id: c.id, server: out.conflict, mine: c.payload });
        }
      }
    });
    // «Invita a un vecino»: the free month comes once the new account has its animals in the cloud.
    if (res.accepted.length) await rewardReferral(db, userId).catch(() => undefined);
    return res;
  });

  app.get("/sync/pull", { onRequest: [app.authenticate] }, async (req, reply) => {
    const q = PullQuery.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "Parámetro since no válido" });
    const roles = await farmRoles(db, req.user.sub);
    const mine = [...roles.keys()];
    if (!mine.length) return { changes: [], cursor: q.data.since, more: false } satisfies PullResponse;
    // Roles that "no ven la plata" never receive the farm's books.
    const noMoney = mine.filter((f) => !canSeeMoney(roles.get(f)!));
    const rows = await db.query<{ table_name: SyncChange["table"]; id: string; payload: Record<string, unknown>; seq: string; origin: string | null }>(
      `SELECT table_name, id, payload, seq, origin FROM records
       WHERE farm_id = ANY($1) AND seq > $2 AND NOT (table_name = 'movements' AND farm_id = ANY($4))
         AND NOT (table_name = ANY($5))
         AND NOT (table_name = 'notes' AND COALESCE(payload->>'shared', '') <> 'true' AND payload->>'createdBy' IS DISTINCT FROM $6)
       ORDER BY seq LIMIT $3`,
      // An app from before a table existed doesn't get it; someone else's personal reminder isn't sent to anyone.
      [mine, q.data.since, PAGE + 1, noMoney, q.data.v >= 2 ? [] : TABLES_SINCE_V2, req.user.sub],
    );
    const page = rows.slice(0, PAGE);
    // The cursor still moves past the phone's own changes, they just aren't sent again.
    const device = deviceOf(req.headers);
    const res: PullResponse = {
      changes: page.filter((r) => !device || r.origin !== device).map((r) => ({ table: r.table_name, id: r.id, payload: hidePrice(r, noMoney) })),
      cursor: page.length ? Number(page[page.length - 1]!.seq) : q.data.since,
      more: rows.length > PAGE,
    };
    return res;
  });
}
