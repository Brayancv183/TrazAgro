import type { SQLiteDatabase } from "expo-sqlite";
import { canSeeMoney, isMilkIncome, SIGNED_TABLES, SYNC_TABLES, type Role, type SyncChange, type SyncTable } from "@trazagro/shared";
import { randomUUID } from "expo-crypto";
import { api } from "../lib/api";
import { syncPhotos } from "./photos";
import { getPref, setPref } from "../db/core";
import { countActive } from "../db/animales";
import type { LocalFarmPlan } from "../lib/plan";
import { syncMilkIncome } from "../db/milk";
import { refreshReferral } from "../lib/referral";
import { refreshPeople } from "../lib/people";
import { syncOrders } from "../db/orders";
import { syncReads } from "../db/campo";

/** Local columns per synced table. Payload keys are camelCase versions of these. */
const COLUMNS: Record<SyncTable, string[]> = {
  farms: ["id", "name", "municipality", "department", "hectares", "ica_registration", "milk_price", "milk_auto_from", "created_at", "updated_at"],
  lots: ["id", "farm_id", "name", "purpose", "max_days", "rest_days", "hectares", "capacity"],
  animals: ["id", "farm_id", "lot_id", "tag_visual", "rfid", "name", "sex", "breed", "birth_date", "origin", "mother_id", "father_id", "sire_note", "prior_calvings", "tags", "status", "created_at", "updated_at"],
  products: ["id", "farm_id", "name", "kind", "unit", "stock", "withdrawal_milk_days", "withdrawal_meat_days", "expires_on", "min_stock", "ml_per_dose", "pack_size", "pack_name"],
  stock: ["id", "farm_id", "product_id", "quantity", "date", "note", "created_by", "created_at", "updated_at", "deleted"],
  events: ["id", "farm_id", "animal_id", "type", "date", "product_id", "product_name", "withdrawal_milk_days", "withdrawal_meat_days", "dose", "quantity", "weight_kg", "weight_method", "calf_id", "sire_id", "symptom", "notes", "created_by", "created_at", "updated_at", "deleted"],
  movements: ["id", "farm_id", "kind", "category", "amount", "date", "description", "animal_id", "receipt_uri", "liters", "unit_price", "milk_from", "created_by", "created_at", "updated_at", "deleted"],
  milk: ["id", "farm_id", "date", "session", "animal_id", "liters", "use", "created_by", "created_at", "updated_at", "deleted"],
  notes: ["id", "farm_id", "title", "date", "time", "shared", "created_by", "created_at", "updated_at", "deleted"],
};

const camel = (col: string) => col.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

/** Writes a record received from the server. */
async function applyChange(db: SQLiteDatabase, c: SyncChange) {
  // A deleted lot: its animals stay without a lot (their own update comes too, this covers the order).
  if (c.table === "lots" && c.payload.deleted) {
    await db.runAsync("UPDATE animals SET lot_id = NULL WHERE lot_id = ?", c.id);
    await db.runAsync("DELETE FROM lots WHERE id = ?", c.id);
    return;
  }
  const cols = COLUMNS[c.table];
  // A table of a newer app: it can't be kept here, and it must not stop the rest.
  if (!cols) return;
  const values = cols.map((col) => {
    const v = c.payload[camel(col)];
    if (v === undefined || v === null) return col === "deleted" || col === "shared" ? 0 : null;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "object") return JSON.stringify(v); // tags: string[]
    return v as string | number;
  });
  const conflict = `DO UPDATE SET ${cols.filter((x) => x !== "id").map((x) => `${x} = excluded.${x}`).join(", ")}`;
  await db.runAsync(
    `INSERT INTO ${c.table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")}) ON CONFLICT(id) ${conflict}`,
    ...values,
  );
}

async function getState(db: SQLiteDatabase, key: string) {
  return (await db.getFirstAsync<{ value: string }>("SELECT value FROM sync_state WHERE key = ?", key))?.value;
}

async function setState(db: SQLiteDatabase, key: string, value: string) {
  await db.runAsync("INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value);
}

export interface SyncResult {
  pushed: number;
  pulled: number;
  rejected: { id: string; reason: string }[];
  /** Records someone else had changed after this phone did; the other version stayed. */
  conflicts: number;
  photosUp?: number;
  photosDown?: number;
}

/** A record edited on two phones without signal: the newer version stayed and this one is kept to choose. */
export interface SyncConflict {
  table: SyncTable;
  id: string;
  label: string;
  at: string;
  server: Record<string, unknown>;
  mine: Record<string, unknown>;
}

const TABLE_LABEL: Record<SyncTable, string> = { farms: "Finca", lots: "Lote", animals: "Animal", products: "Producto", stock: "Entrada o salida de inventario", events: "Evento", movements: "Movimiento", milk: "Ordeño", notes: "Recordatorio" };

const FIELD_LABEL: Record<string, string> = {
  name: "Nombre", tagVisual: "Arete", rfid: "Chip", sex: "Sexo", breed: "Raza", birthDate: "Nacimiento", lotId: "Lote", status: "Estado",
  liters: "Litros", session: "Ordeño", date: "Fecha", stock: "Cantidad", unit: "Unidad", purpose: "Uso", tags: "Etiquetas", notes: "Nota",
  municipality: "Municipio", hectares: "Hectáreas", deleted: "Borrado", weightKg: "Kilos", dose: "Dosis", quantity: "Cantidad", productName: "Producto", withdrawalMilkDays: "Retiro de leche", withdrawalMeatDays: "Retiro de carne",
  title: "Recordatorio", time: "Hora", use: "Para qué", capacity: "Caben", restDays: "Días de descanso", maxDays: "Días con ganado",
  amount: "Valor", category: "Categoría", description: "Detalle", milkPrice: "Precio de la leche", minStock: "Mínimo", mlPerDose: "ml por dosis", expiresOn: "Vence",
};

function conflictLabel(table: SyncTable, p: Record<string, unknown>) {
  const name = [p.tagVisual, p.name, p.title].filter(Boolean).join(" · ") || (p.date ? `del ${String(p.date)}` : "");
  return `${TABLE_LABEL[table]} ${name}`.trim();
}

/** Fields that differ between the two versions, in words, to help choose. */
export function conflictDiff(c: SyncConflict): string[] {
  const skip = new Set(["updatedAt", "createdAt", "id", "farmId", "createdBy"]);
  const keys = new Set([...Object.keys(c.server), ...Object.keys(c.mine)].filter((k) => !skip.has(k)));
  const show = (v: unknown) => (v === undefined || v === null || v === "" ? "—" : Array.isArray(v) ? v.join(", ") : String(v));
  return [...keys].filter((k) => JSON.stringify(c.server[k] ?? null) !== JSON.stringify(c.mine[k] ?? null))
    .map((k) => `${FIELD_LABEL[k] ?? k}: tú pusiste «${show(c.mine[k])}», quedó «${show(c.server[k])}»`);
}

export async function listConflicts(db: SQLiteDatabase): Promise<SyncConflict[]> {
  try { return JSON.parse((await getState(db, "conflicts")) ?? "[]") as SyncConflict[]; } catch { return []; }
}

/** "Dejar la otra": the other phone's version is already on this one; only the notice goes away. */
export async function dropConflict(db: SQLiteDatabase, id: string) {
  await setState(db, "conflicts", JSON.stringify((await listConflicts(db)).filter((c) => c.id !== id)));
}

/** "Usar mi versión": saves this phone's version again as the newest one, so it wins on the next sync. */
export async function keepMine(db: SQLiteDatabase, c: SyncConflict) {
  const now = new Date().toISOString();
  const payload = { ...c.mine, updatedAt: now };
  await db.withTransactionAsync(async () => {
    await applyChange(db, { table: c.table, id: c.id, payload });
    await db.runAsync("INSERT INTO sync_outbox (table_name, record_id, op, payload, created_at) VALUES (?,?,?,?,?)", c.table, c.id, "update", JSON.stringify(payload), now);
  });
  await dropConflict(db, c.id);
}

let running: Promise<SyncResult> | null = null;

/** Uploads the outbox, then downloads everything new. Safe to call often; concurrent calls share one run. */
export function runSync(db: SQLiteDatabase, token: string): Promise<SyncResult> {
  running ??= doSync(db, token).finally(() => { running = null; });
  return running;
}

/**
 * This install's id, sent with every sync so the server doesn't return the phone's own changes. It lives in
 * sync_state, which sign-out clears: after signing in again the phone gets a new id and re-downloads everything.
 */
async function deviceId(db: SQLiteDatabase): Promise<string> {
  const saved = await getState(db, "device");
  if (saved) return saved;
  const id = randomUUID();
  await setState(db, "device", id);
  return id;
}

async function doSync(db: SQLiteDatabase, token: string, again = false): Promise<SyncResult> {
  const device = await deviceId(db);
  const result: SyncResult = { pushed: 0, pulled: 0, rejected: [], conflicts: 0 };
  let conflicts = await listConflicts(db);
  // The first time, who this phone belongs to: what goes up now is signed with it.
  if (!(await getPref(db, "me"))) await refreshPeople(db, token).catch(() => undefined);

  // 1. Push: newest payload per record, in outbox order. Rejected rows stay in the outbox (shown to the
  // person and retried next run); `after` skips past them within this run.
  let after = 0;
  for (;;) {
    const rows = await db.getAllAsync<{ seq: number; table_name: string; record_id: string; op: string; payload: string }>(
      "SELECT seq, table_name, record_id, op, payload FROM sync_outbox WHERE seq > ? ORDER BY seq LIMIT 300",
      after,
    );
    if (!rows.length) break;
    const latest = new Map<string, SyncChange>();
    const me = await getPref(db, "me");
    for (const r of rows) {
      if (!SYNC_TABLES.includes(r.table_name as SyncTable)) continue;
      latest.set(`${r.table_name}:${r.record_id}`, { table: r.table_name as SyncTable, id: r.record_id, payload: JSON.parse(r.payload) });
    }
    const res = await api.push(token, [...latest.values()], device);
    const maxSeq = rows[rows.length - 1]!.seq;
    const accepted = new Set(res.accepted);
    await db.withTransactionAsync(async () => {
      for (const r of rows) {
        if (!accepted.has(r.record_id)) continue;
        await db.runAsync("DELETE FROM sync_outbox WHERE seq = ?", r.seq);
        // Written before this phone knew its account: the server signed it with this one.
        if (me && r.op === "insert" && SIGNED_TABLES.includes(r.table_name as SyncTable)) await db.runAsync(`UPDATE ${r.table_name} SET created_by = ? WHERE id = ? AND created_by IS NULL`, me, r.record_id);
      }
    });
    result.pushed += res.accepted.length;
    result.rejected.push(...res.rejected);
    // The newer version from the other phone goes onto this one; this phone's version waits in Cuenta to choose.
    for (const c of res.conflicts ?? []) {
      await applyChange(db, { table: c.table, id: c.id, payload: c.server });
      // Automatic milk income is worked out again below, nobody has to choose.
      if (c.table === "movements" && isMilkIncome(c.id)) continue;
      const item: SyncConflict = { table: c.table, id: c.id, label: conflictLabel(c.table, c.server), at: new Date().toISOString(), server: c.server, mine: c.mine };
      conflicts = [item, ...conflicts.filter((x) => x.id !== c.id)].slice(0, 20);
      result.conflicts += 1;
    }
    after = maxSeq;
    if (rows.length < 300) break;
  }

  // Rejections are kept so the person can see them in Cuenta and decide to discard them.
  await setState(db, "rejected", JSON.stringify(result.rejected));
  await setState(db, "conflicts", JSON.stringify(conflicts));

  // 2. Roles per farm (used to hide what a role can't do). A farm the person just joined has records
  // older than our cursor, so a new farm means pulling everything again (inserts are idempotent).
  const mine = await api.myFarms(token);
  const known = new Set<string>(JSON.parse((await getState(db, "farms")) ?? "[]"));
  // Someone who starts to see the farm's money needs what was left out of their earlier downloads.
  for (const f of mine) {
    const before = (await getPref(db, `role:${f.farmId}`)) as Role | undefined;
    if (before && !canSeeMoney(before) && canSeeMoney(f.role)) await setState(db, "cursor", "0");
  }
  for (const f of mine) await db.runAsync("INSERT INTO prefs (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", `role:${f.farmId}`, f.role);
  if (mine.some((f) => !known.has(f.farmId))) await setState(db, "cursor", "0");
  await setState(db, "farms", JSON.stringify(mine.map((f) => f.farmId)));

  // Farms the person no longer belongs to (removed from the team) leave this phone, unless they still
  // have unsent changes (a farm created here is only on the server after its push is accepted).
  // A farm this phone OWNS can't be taken away by anyone (the server never removes an owner): if the server no
  // longer has it, its database was reset or restored from an older copy, so everything goes up again instead.
  const member = new Set(mine.map((f) => f.farmId));
  const local = await db.getAllAsync<{ id: string }>("SELECT id FROM farms WHERE is_demo = 0");
  // Farms the owner deleted from another phone leave this one too (with whatever was still waiting to go up).
  // If that list can't be read, nothing is removed or uploaded again this time: the next sync decides.
  let deleted: Set<string> | undefined = new Set();
  if (local.some(({ id }) => !member.has(id))) deleted = await api.deletedFarms(token).then((l) => new Set(l), () => undefined);
  let requeued = false;
  for (const { id } of local) {
    if (member.has(id) || !deleted) continue;
    if (deleted.has(id)) { await forgetFarm(db, id); continue; }
    const pending = await db.getFirstAsync("SELECT 1 FROM sync_outbox WHERE payload LIKE ? LIMIT 1", `%${id}%`);
    if (pending) continue;
    if ((await getPref(db, `role:${id}`)) === "dueno") requeued = (await requeueFarm(db, id)) || requeued;
    else await removeFarmData(db, id);
  }
  if (requeued && !again) {
    // Start over against the server's new numbering: upload the farm, then download everything from the beginning.
    await setState(db, "cursor", "0");
    await setState(db, "farms", "[]");
    return doSync(db, token, true);
  }

  // 3. Pull: page through everything after the saved cursor. The server orders by change, so an edited
  // animal can arrive after its own events, even on a later page: foreign keys are checked off while
  // applying (PRAGMA can't change inside a transaction) and each page is applied parents first.
  let cursor = Number((await getState(db, "cursor")) ?? 0);
  await db.execAsync("PRAGMA foreign_keys = OFF");
  try {
    for (;;) {
      const page = await api.pull(token, cursor, device);
      const ordered = [...page.changes].sort((a, b) => SYNC_TABLES.indexOf(a.table) - SYNC_TABLES.indexOf(b.table));
      await db.withTransactionAsync(async () => {
        // Something saved here while this sync was running still has to go up: the older copy must not cover it.
        const unsent = new Set((await db.getAllAsync<{ k: string }>("SELECT DISTINCT table_name || ':' || record_id AS k FROM sync_outbox WHERE seq > ?", after)).map((r) => r.k));
        for (const c of ordered) if (!unsent.has(`${c.table}:${c.id}`)) await applyChange(db, c);
        await setState(db, "cursor", String(page.cursor));
      });
      result.pulled += page.changes.length;
      cursor = page.cursor;
      if (!page.more) break;
    }
  } finally {
    await db.execAsync("PRAGMA foreign_keys = ON");
  }

  // The milk others wrote (a cowhand's phone, for example) adds its income here, and corrections change it.
  for (const f of mine) if (canSeeMoney(f.role)) await syncMilkIncome(db, f.farmId);

  await setState(db, "last_sync", new Date().toISOString());
  // 4. Photos: a few per sync, so a weak signal never blocks the records.
  try {
    const p = await syncPhotos(db, token);
    result.photosUp = p.up;
    result.photosDown = p.down;
  } catch {
    // Next sync tries again.
  }
  // 5. The plan as the server enforces it, so the phone warns at the same limits.
  try {
    const plan = await api.myPlan(token);
    await setPref(db, "plan", plan.plan);
    await setPref(db, "plan_until", plan.until ?? "");
    await setPref(db, "plan_trial", plan.trial ? JSON.stringify(plan.trial) : plan.trialUsed ? JSON.stringify({ plan: "esencial", until: "2000-01-01" }) : "");
    // A free month from «Invita a un vecino» looks like a trial but doesn't use up the one of passing the Gratis limit.
    await setPref(db, "plan_trial_used", plan.trialUsed ? "1" : "0");
  } catch {
    // Keeps the last known plan.
  }
  // The plan behind the farms of others is their owner's. `base` = active animals here now, to count the ones added offline.
  try {
    const plans: LocalFarmPlan[] = [];
    for (const p of await api.farmPlans(token)) plans.push({ ...p, base: await countActive(db, p.farmId) });
    await setPref(db, "farm_plans", JSON.stringify(plans));
  } catch {
    // Keeps the last known ones.
  }
  // 6. The account's invitation code, so PDFs made without signal still carry it.
  await refreshReferral(db, token).catch(() => undefined);
  // 7. Names for «quién anotó», alerts read on the person's other phones and orders of the Tienda. Each on its own:
  // if one fails, the next sync brings it.
  await refreshPeople(db, token).catch(() => undefined);
  await syncReads(db, token).catch(() => undefined);
  await syncOrders(db, token).catch(() => undefined);
  return result;
}

export interface SyncStatus {
  pending: number;
  lastSync?: string;
  /** Changes the server refused on the last sync, still waiting in the outbox. */
  rejected: { id: string; reason: string }[];
  conflicts: SyncConflict[];
}

export async function syncStatus(db: SQLiteDatabase): Promise<SyncStatus> {
  const row = await db.getFirstAsync<{ n: number }>("SELECT COUNT(DISTINCT table_name || record_id) AS n FROM sync_outbox");
  const rejected: SyncStatus["rejected"] = JSON.parse((await getState(db, "rejected")) ?? "[]");
  const waiting = new Set((await db.getAllAsync<{ record_id: string }>("SELECT DISTINCT record_id FROM sync_outbox")).map((r) => r.record_id));
  return { pending: row?.n ?? 0, lastSync: await getState(db, "last_sync"), rejected: rejected.filter((r) => waiting.has(r.id)), conflicts: await listConflicts(db) };
}

/** Drops refused changes from the outbox. The local copy stays; the server keeps its own version. */
export async function discardRejected(db: SQLiteDatabase, ids: string[]) {
  await db.withTransactionAsync(async () => {
    for (const id of ids) await db.runAsync("DELETE FROM sync_outbox WHERE record_id = ?", id);
    await setState(db, "rejected", "[]");
  });
}


/** A local row as the record that travels, with everything the phone holds (corrections and deletions too). */
function rowToPayload(table: SyncTable, row: Record<string, unknown>): { id: string } {
  const out: Record<string, unknown> = {};
  for (const col of COLUMNS[table]) {
    const v = row[col];
    if (v === null || v === undefined) continue;
    if (col === "deleted" || col === "shared") { if (v) out[col] = true; } else out[camel(col)] = col === "tags" ? JSON.parse(String(v)) : v;
  }
  return out as { id: string };
}

/** Puts a whole farm back in the outbox, parents first (the order of SYNC_TABLES). */
async function requeueFarm(db: SQLiteDatabase, farmId: string): Promise<boolean> {
  if (!(await db.getFirstAsync("SELECT 1 FROM farms WHERE id = ?", farmId))) return false;
  const rows: [SyncTable, { id: string }][] = [];
  for (const t of SYNC_TABLES) {
    const list = await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${t} WHERE ${t === "farms" ? "id" : "farm_id"} = ?`, farmId);
    for (const r of list) rows.push([t, rowToPayload(t, r)]);
  }
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (const [table, payload] of rows) {
      await db.runAsync("INSERT INTO sync_outbox (table_name, record_id, op, payload, created_at) VALUES (?,?,?,?,?)", table, payload.id, "insert", JSON.stringify(payload), now);
    }
  });
  return true;
}

/** Is this farm already in the cloud? (It is among the farms of the last sync.) */
export async function farmInCloud(db: SQLiteDatabase, farmId: string): Promise<boolean> {
  try { return (JSON.parse((await getState(db, "farms")) ?? "[]") as string[]).includes(farmId); } catch { return false; }
}

/** A deleted farm leaves this phone completely: its records, its changes still waiting to go up and its prefs. */
export async function forgetFarm(db: SQLiteDatabase, farmId: string) {
  await db.runAsync("DELETE FROM sync_outbox WHERE payload LIKE ?", `%${farmId}%`);
  await removeFarmData(db, farmId);
  if ((await getPref(db, "current_farm")) === farmId) await db.runAsync("DELETE FROM prefs WHERE key = 'current_farm'");
  const known: string[] = JSON.parse((await getState(db, "farms")) ?? "[]");
  await setState(db, "farms", JSON.stringify(known.filter((x) => x !== farmId)));
}

/** What belongs to a farm on this phone, children first. */
const FARM_TABLES = ["photos", "notes", "milk", "events", "movements", "stock", "products", "animals", "lots"] as const;

/** Deletes one farm and everything recorded on it from this phone (not from the server). */
async function removeFarmData(db: SQLiteDatabase, farmId: string) {
  await db.withTransactionAsync(async () => {
    for (const t of FARM_TABLES) await db.runAsync(`DELETE FROM ${t} WHERE farm_id = ?`, farmId);
    await db.runAsync("DELETE FROM farms WHERE id = ?", farmId);
    for (const k of ["role", "people", "alertas_leidas", "orders"]) await db.runAsync("DELETE FROM prefs WHERE key = ?", `${k}:${farmId}`);
  });
}

/**
 * Sign-out on a shared phone: removes every real (non-demo) farm and its records, the outbox and the
 * sync state, so the next person who logs in neither sees nor uploads the previous account's data.
 */
export async function clearAccountData(db: SQLiteDatabase) {
  await db.withTransactionAsync(async () => {
    const real = "(SELECT id FROM farms WHERE is_demo = 0)";
    for (const t of FARM_TABLES) {
      await db.runAsync(`DELETE FROM ${t} WHERE farm_id IN ${real}`);
    }
    await db.runAsync("DELETE FROM farms WHERE is_demo = 0");
    // The VetConecta conversation and its count belong to the account. The account's invitation code goes too: the next person's PDFs must carry their own.
    const demo = (await db.getAllAsync<{ id: string }>("SELECT id FROM farms")).map((x) => x.id);
    for (const { key } of await db.getAllAsync<{ key: string }>("SELECT key FROM prefs WHERE key LIKE 'alertas_leidas:%' OR key LIKE 'orders:%'")) {
      if (!demo.includes(key.slice(key.indexOf(":") + 1))) await db.runAsync("DELETE FROM prefs WHERE key = ?", key);
    }
    await db.runAsync("DELETE FROM prefs WHERE key LIKE 'people:%' OR key LIKE 'role:%' OR key LIKE 'ia:%' OR key IN ('current_farm', 'farm_plans', 'referral', 'vet_chat', 'agenda_done', 'widget_farm', 'me')");
    await db.runAsync("DELETE FROM sync_outbox");
    await db.runAsync("DELETE FROM sync_state");
  });
}
