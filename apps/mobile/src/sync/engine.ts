import type { SQLiteDatabase } from "expo-sqlite";
import { APPEND_ONLY, SYNC_TABLES, type SyncChange, type SyncTable } from "@trazagro/shared";
import { randomUUID } from "expo-crypto";
import { api } from "../lib/api";
import { syncPhotos } from "./photos";
import { getPref, setPref } from "../db/core";
import { loadFarmBundle } from "../db/bundle";
import { listMilk } from "../db/milk";

/** Local columns per synced table. Payload keys are camelCase versions of these. */
const COLUMNS: Record<SyncTable, string[]> = {
  farms: ["id", "name", "municipality", "department", "hectares", "ica_registration", "created_at", "updated_at"],
  lots: ["id", "farm_id", "name", "purpose", "max_days", "rest_days"],
  animals: ["id", "farm_id", "lot_id", "tag_visual", "rfid", "name", "sex", "breed", "birth_date", "origin", "mother_id", "father_id", "sire_note", "tags", "status", "created_at", "updated_at"],
  products: ["id", "farm_id", "name", "kind", "unit", "stock", "withdrawal_milk_days", "withdrawal_meat_days", "expires_on", "min_stock", "ml_per_dose", "pack_size", "pack_name"],
  events: ["id", "farm_id", "animal_id", "type", "date", "product_id", "dose", "quantity", "weight_kg", "weight_method", "calf_id", "notes", "created_by", "created_at"],
  movements: ["id", "farm_id", "kind", "category", "amount", "date", "description", "animal_id", "receipt_uri", "created_at"],
  milk: ["id", "farm_id", "date", "session", "animal_id", "liters", "created_at", "updated_at", "deleted"],
};

const camel = (col: string) => col.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

/** Writes a record received from the server. Append-only rows are kept as first received. */
async function applyChange(db: SQLiteDatabase, c: SyncChange) {
  // A deleted lot: its animals stay without a lot (their own update comes too, this covers the order).
  if (c.table === "lots" && c.payload.deleted) {
    await db.runAsync("UPDATE animals SET lot_id = NULL WHERE lot_id = ?", c.id);
    await db.runAsync("DELETE FROM lots WHERE id = ?", c.id);
    return;
  }
  const cols = COLUMNS[c.table];
  const values = cols.map((col) => {
    const v = c.payload[camel(col)];
    if (v === undefined || v === null) return col === "deleted" ? 0 : null;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "object") return JSON.stringify(v); // tags: string[]
    return v as string | number;
  });
  const conflict = APPEND_ONLY.has(c.table)
    ? "DO NOTHING"
    : `DO UPDATE SET ${cols.filter((x) => x !== "id").map((x) => `${x} = excluded.${x}`).join(", ")}`;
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

const TABLE_LABEL: Record<SyncTable, string> = { farms: "Finca", lots: "Lote", animals: "Animal", products: "Producto", events: "Evento", movements: "Movimiento", milk: "Ordeño" };

const FIELD_LABEL: Record<string, string> = {
  name: "Nombre", tagVisual: "Arete", rfid: "Chip", sex: "Sexo", breed: "Raza", birthDate: "Nacimiento", lotId: "Lote", status: "Estado",
  liters: "Litros", session: "Ordeño", date: "Fecha", stock: "Cantidad", unit: "Unidad", purpose: "Uso", tags: "Etiquetas", notes: "Nota",
  municipality: "Municipio", hectares: "Hectáreas", deleted: "Borrado", minStock: "Mínimo", mlPerDose: "ml por dosis", expiresOn: "Vence",
};

function conflictLabel(table: SyncTable, p: Record<string, unknown>) {
  const name = [p.tagVisual, p.name].filter(Boolean).join(" · ") || (p.date ? `del ${String(p.date)}` : "");
  return `${TABLE_LABEL[table]} ${name}`.trim();
}

/** Fields that differ between the two versions, in words, to help choose. */
export function conflictDiff(c: SyncConflict): string[] {
  const skip = new Set(["updatedAt", "createdAt", "id", "farmId"]);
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

  // 1. Push: newest payload per record, in outbox order. Rejected rows stay in the outbox (shown to the
  // person and retried next run); `after` skips past them within this run.
  let after = 0;
  for (;;) {
    const rows = await db.getAllAsync<{ seq: number; table_name: string; record_id: string; payload: string }>(
      "SELECT seq, table_name, record_id, payload FROM sync_outbox WHERE seq > ? ORDER BY seq LIMIT 300",
      after,
    );
    if (!rows.length) break;
    const latest = new Map<string, SyncChange>();
    for (const r of rows) {
      if (!SYNC_TABLES.includes(r.table_name as SyncTable)) continue;
      latest.set(`${r.table_name}:${r.record_id}`, { table: r.table_name as SyncTable, id: r.record_id, payload: JSON.parse(r.payload) });
    }
    const res = await api.push(token, [...latest.values()], device);
    const maxSeq = rows[rows.length - 1]!.seq;
    const accepted = new Set(res.accepted);
    await db.withTransactionAsync(async () => {
      for (const r of rows) if (accepted.has(r.record_id)) await db.runAsync("DELETE FROM sync_outbox WHERE seq = ?", r.seq);
    });
    result.pushed += res.accepted.length;
    result.rejected.push(...res.rejected);
    // The newer version from the other phone goes onto this one; this phone's version waits in Cuenta to choose.
    for (const c of res.conflicts ?? []) {
      await applyChange(db, { table: c.table, id: c.id, payload: c.server });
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
        for (const c of ordered) await applyChange(db, c);
        await setState(db, "cursor", String(page.cursor));
      });
      result.pulled += page.changes.length;
      cursor = page.cursor;
      if (!page.more) break;
    }
  } finally {
    await db.execAsync("PRAGMA foreign_keys = ON");
  }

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
    await setPref(db, "plan_trial", plan.trial ? JSON.stringify(plan.trial) : plan.trialUsed ? JSON.stringify({ plan: "esencial", until: "2000-01-01" }) : "");
  } catch {
    // Keeps the last known plan.
  }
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


/** Puts a whole farm back in the outbox (farm first, then lots, animals, products, events, money and milk). */
async function requeueFarm(db: SQLiteDatabase, farmId: string): Promise<boolean> {
  const b = await loadFarmBundle(db, farmId);
  if (!b.farm) return false;
  const milk = await listMilk(db, farmId);
  const rows: [SyncTable, { id: string }][] = [
    ["farms", b.farm], ...b.lots.map((x) => ["lots", x] as [SyncTable, { id: string }]), ...b.animals.map((x) => ["animals", x] as [SyncTable, { id: string }]),
    ...b.products.map((x) => ["products", x] as [SyncTable, { id: string }]), ...b.events.map((x) => ["events", x] as [SyncTable, { id: string }]),
    ...b.movements.map((x) => ["movements", x] as [SyncTable, { id: string }]), ...milk.map((x) => ["milk", x] as [SyncTable, { id: string }]),
  ];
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

/** Deletes one farm and everything recorded on it from this phone (not from the server). */
async function removeFarmData(db: SQLiteDatabase, farmId: string) {
  await db.withTransactionAsync(async () => {
    for (const t of ["photos", "milk", "events", "movements", "products", "animals", "lots"]) await db.runAsync(`DELETE FROM ${t} WHERE farm_id = ?`, farmId);
    await db.runAsync("DELETE FROM farms WHERE id = ?", farmId);
    await db.runAsync("DELETE FROM prefs WHERE key = ?", `role:${farmId}`);
  });
}

/**
 * Sign-out on a shared phone: removes every real (non-demo) farm and its records, the outbox and the
 * sync state, so the next person who logs in neither sees nor uploads the previous account's data.
 */
export async function clearAccountData(db: SQLiteDatabase) {
  await db.withTransactionAsync(async () => {
    const real = "(SELECT id FROM farms WHERE is_demo = 0)";
    for (const t of ["photos", "milk", "events", "movements", "products", "animals", "lots"]) {
      await db.runAsync(`DELETE FROM ${t} WHERE farm_id IN ${real}`);
    }
    await db.runAsync("DELETE FROM farms WHERE is_demo = 0");
    await db.runAsync("DELETE FROM prefs WHERE key LIKE 'role:%' OR key = 'current_farm'");
    await db.runAsync("DELETE FROM sync_outbox");
    await db.runAsync("DELETE FROM sync_state");
  });
}
