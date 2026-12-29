import type { SQLiteDatabase } from "expo-sqlite";
import { seedDemo, seedDemoV5 } from "./seed";
import { outbox, toFarm, type Row } from "./core";

/** Adds a column unless it is already there (an update of an older app version may have stopped halfway). */
async function addColumn(db: SQLiteDatabase, table: string, definition: string) {
  const name = definition.split(" ")[0]!;
  const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === name)) await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${definition};`);
}

/** The automatic milk sale was a setting of this phone; it moves to the farm, counting milkings from now on. */
async function moveMilkPrice(db: SQLiteDatabase) {
  const now = new Date().toISOString();
  const pref = async (key: string) => (await db.getFirstAsync<{ value: string }>("SELECT value FROM prefs WHERE key = ?", key))?.value;
  for (const f of await db.getAllAsync<Row>("SELECT * FROM farms")) {
    const price = Number((await pref(`milkPrice:${f.id}`)) ?? 0);
    const role = await pref(`role:${f.id}`);
    if (!(price > 0) || (role && role !== "dueno" && role !== "administrador")) continue;
    const from = (await pref(`milkAuto:${f.id}`)) === "1" ? now : null;
    await db.runAsync("UPDATE farms SET milk_price = ?, milk_auto_from = ?, updated_at = ? WHERE id = ?", price, from, now, f.id);
    await outbox(db, f.id, "farms", f.id, "update", toFarm({ ...f, milk_price: price, milk_auto_from: from, updated_at: now }));
  }
  await db.runAsync("DELETE FROM prefs WHERE key LIKE 'milkPrice:%' OR key LIKE 'milkAuto:%'");
}

/** Step i takes the database from version i to i + 1. */
const STEPS: ((db: SQLiteDatabase) => Promise<void>)[] = [
  // 0 → 1
  async (db) => {
    await db.execAsync(`
CREATE TABLE IF NOT EXISTS farms (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  municipality TEXT NOT NULL,
  department TEXT NOT NULL,
  hectares REAL,
  ica_registration TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lots (
  id TEXT PRIMARY KEY NOT NULL,
  farm_id TEXT NOT NULL REFERENCES farms(id),
  name TEXT NOT NULL,
  purpose TEXT
);
CREATE TABLE IF NOT EXISTS animals (
  id TEXT PRIMARY KEY NOT NULL,
  farm_id TEXT NOT NULL REFERENCES farms(id),
  lot_id TEXT REFERENCES lots(id),
  tag_visual TEXT,
  rfid TEXT,
  name TEXT,
  sex TEXT NOT NULL CHECK (sex IN ('hembra','macho')),
  breed TEXT,
  birth_date TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('nacido','comprado')),
  mother_id TEXT REFERENCES animals(id),
  father_id TEXT REFERENCES animals(id),
  sire_note TEXT,
  status TEXT NOT NULL DEFAULT 'activo',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS animals_tag ON animals(farm_id, tag_visual) WHERE tag_visual IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS animals_rfid ON animals(farm_id, rfid) WHERE rfid IS NOT NULL;
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY NOT NULL,
  farm_id TEXT NOT NULL REFERENCES farms(id),
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  unit TEXT NOT NULL,
  stock REAL NOT NULL DEFAULT 0,
  withdrawal_milk_days INTEGER NOT NULL DEFAULT 0,
  withdrawal_meat_days INTEGER NOT NULL DEFAULT 0,
  expires_on TEXT
);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY NOT NULL,
  farm_id TEXT NOT NULL REFERENCES farms(id),
  animal_id TEXT NOT NULL REFERENCES animals(id),
  type TEXT NOT NULL,
  date TEXT NOT NULL,
  product_id TEXT REFERENCES products(id),
  dose TEXT,
  weight_kg REAL,
  weight_method TEXT,
  calf_id TEXT REFERENCES animals(id),
  notes TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_animal ON events(animal_id, date);
CREATE TABLE IF NOT EXISTS movements (
  id TEXT PRIMARY KEY NOT NULL,
  farm_id TEXT NOT NULL REFERENCES farms(id),
  kind TEXT NOT NULL CHECK (kind IN ('ingreso','gasto')),
  category TEXT NOT NULL,
  amount REAL NOT NULL,
  date TEXT NOT NULL,
  description TEXT NOT NULL,
  animal_id TEXT REFERENCES animals(id),
  receipt_uri TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  op TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`);
    await seedDemo(db);
  },
  // 1 → 2
  async (db) => {
    // Product use per event, so stock = purchased stock − SUM(quantity) and offline uses never clash.
    await addColumn(db, "events", "quantity REAL");
  },
  // 2 → 3
  async (db) => {
    // Sync bookkeeping: pull cursor and last successful sync time.
    await db.execAsync("CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);");
  },
  // 3 → 4
  async (db) => {
    // Two phones offline can tag different animals with the same number; the server keeps both. A unique
    // index here made that pull fail forever, so duplicates are allowed and shown as an alert instead.
    await db.execAsync(`
DROP INDEX IF EXISTS animals_tag;
DROP INDEX IF EXISTS animals_rfid;
CREATE INDEX IF NOT EXISTS animals_tag ON animals(farm_id, tag_visual);
CREATE INDEX IF NOT EXISTS animals_rfid ON animals(farm_id, rfid);
CREATE TABLE IF NOT EXISTS prefs (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
`);
  },
  // 4 → 5
  async (db) => {
    // Milk production (per cow or the whole tank), synced like events.
    await db.execAsync(`
CREATE TABLE IF NOT EXISTS milk (
  id TEXT PRIMARY KEY NOT NULL,
  farm_id TEXT NOT NULL REFERENCES farms(id),
  date TEXT NOT NULL,
  session TEXT NOT NULL,
  animal_id TEXT REFERENCES animals(id),
  liters REAL NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS milk_farm ON milk(farm_id, date);
`);
    await seedDemoV5(db);
  },
  // 5 → 6
  async (db) => {
    // Demo farms were seeded "today", so animals added to them never showed up as ICA arrivals.
    await db.execAsync(`
UPDATE animals SET created_at = strftime('%Y-%m-%dT12:00:00.000Z', 'now', '-400 days')
  WHERE farm_id IN (SELECT id FROM farms WHERE is_demo = 1) AND created_at = (SELECT created_at FROM farms f WHERE f.id = animals.farm_id);
UPDATE farms SET created_at = strftime('%Y-%m-%dT12:00:00.000Z', 'now', '-400 days') WHERE is_demo = 1;
`);
  },
  // 6 → 7
  async (db) => {
    // Photos taken on the farm (animal or event). Local only for now: the files stay on this phone.
    await db.execAsync(`
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY NOT NULL,
  farm_id TEXT NOT NULL,
  animal_id TEXT,
  event_id TEXT,
  uri TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS photos_animal ON photos(animal_id, created_at);
`);
  },
  // 7 → 8
  async (db) => {
    // Free labels per animal (JSON array) and editable milkings (correction date + tombstone).
    await addColumn(db, "animals", "tags TEXT");
    await addColumn(db, "milk", "updated_at TEXT");
    await addColumn(db, "milk", "deleted INTEGER NOT NULL DEFAULT 0");
  },
  // 8 → 9
  async (db) => {
    // Pasture rotation: warn after N days with cattle, and after N days of rest.
    await addColumn(db, "lots", "max_days INTEGER");
    await addColumn(db, "lots", "rest_days INTEGER");
  },
  // 9 → 10
  async (db) => {
    // Optional minimum stock per product, to warn before it runs out.
    await addColumn(db, "products", "min_stock REAL");
  },
  // 10 → 11
  async (db) => {
    // Photo of each inventory product (the bottle, the bag, its label). Local only, like the other photos.
    await addColumn(db, "photos", "product_id TEXT");
  },
  // 11 → 12
  async (db) => {
    // Photos backed up in the cloud: 1 once this phone uploaded it (or it came down from the cloud).
    await addColumn(db, "photos", "uploaded INTEGER NOT NULL DEFAULT 0");
  },
  // 12 → 13
  async (db) => {
    // How many ml one dose is, so a dose can be written in ml or in dosis.
    await addColumn(db, "products", "ml_per_dose REAL");
  },
  // 13 → 14
  async (db) => {
    // Contenido por envase: a «frasco de 500 ml» to buy in frascos and apply in ml.
    await addColumn(db, "products", "pack_size REAL");
    await addColumn(db, "products", "pack_name TEXT");
  },
  // 14 → 15
  async (db) => {
    // Foto del recibo: a photo tied to a Costos movement.
    await addColumn(db, "photos", "movement_id TEXT");
  },
  // 15 → 16
  async (db) => {
    // Aviso de brote: why an animal is treated (diarrea, cojera…).
    await addColumn(db, "events", "symptom TEXT");
  },
  // 16 → 17
  async (db) => {
    // Documents of an animal (certificado de pureza…) and the shared Papelera. deleted_synced = 0 while the cloud
    // doesn't know yet that it went to (or came back from) the Papelera.
    await addColumn(db, "photos", "doc TEXT");
    await addColumn(db, "photos", "deleted_at TEXT");
    await addColumn(db, "photos", "deleted_synced INTEGER NOT NULL DEFAULT 1");
  },
  // 17 → 18
  async (db) => {
    // Corrections: events and movements can be edited or deleted (tombstone), and each event keeps the product as it was.
    for (const c of ["product_name TEXT", "withdrawal_milk_days INTEGER", "withdrawal_meat_days INTEGER", "updated_at TEXT", "deleted INTEGER NOT NULL DEFAULT 0"]) await addColumn(db, "events", c);
    for (const c of ["liters REAL", "unit_price REAL", "milk_from TEXT", "updated_at TEXT", "deleted INTEGER NOT NULL DEFAULT 0"]) await addColumn(db, "movements", c);
    // Milk price of the farm, shared by every phone of its owner and administrators (before, a setting of one phone).
    await addColumn(db, "farms", "milk_price REAL");
    await addColumn(db, "farms", "milk_auto_from TEXT");
    // Units in and out, one record each (products.stock stays as the starting amount).
    await db.execAsync(`
CREATE TABLE IF NOT EXISTS stock (
  id TEXT PRIMARY KEY NOT NULL,
  farm_id TEXT NOT NULL REFERENCES farms(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  quantity REAL NOT NULL,
  date TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS stock_product ON stock(product_id);
`);
    await moveMilkPrice(db);
  },
  // 18 → 19
  async (db) => {
    // Who wrote each record (events already had it), the bull of a service, what the milk was for and the size of a lot.
    for (const t of ["milk", "movements", "stock"]) await addColumn(db, t, "created_by TEXT");
    await addColumn(db, "events", "sire_id TEXT");
    await addColumn(db, "milk", "use TEXT");
    await addColumn(db, "lots", "hectares REAL");
    await addColumn(db, "lots", "capacity INTEGER");
    // Reminders of the Agenda: before, a setting of one phone.
    await db.execAsync(`
CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY NOT NULL,
  farm_id TEXT NOT NULL REFERENCES farms(id),
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  shared INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS notes_farm ON notes(farm_id, date);
`);
    await moveAgendaNotes(db);
    // The server doesn't send the new tables to older apps: download everything once more, so none is missing.
    await db.runAsync("DELETE FROM sync_state WHERE key = 'cursor'");
  },
  // 19 → 20
  async (db) => {
    // Births from before the animal was registered: a bought cow is a cow, not a heifer.
    await addColumn(db, "animals", "prior_calvings INTEGER");
    // Animals received before this column existed lost the value: download them once more.
    await db.runAsync("DELETE FROM sync_state WHERE key = 'cursor'");
  },
];

/** The reminders kept in the setting `agenda_notes` become records, and those of real farms wait to go up. */
async function moveAgendaNotes(db: SQLiteDatabase) {
  const saved = await db.getFirstAsync<{ value: string }>("SELECT value FROM prefs WHERE key = 'agenda_notes'");
  if (!saved) return;
  let list: { id: string; farmId: string; title: string; date: string; time: string }[] = [];
  try { list = JSON.parse(saved.value); } catch { /* A damaged setting has nothing to move. */ }
  const farms = new Map((await db.getAllAsync<{ id: string; is_demo: number }>("SELECT id, is_demo FROM farms")).map((f) => [f.id, !!f.is_demo]));
  const now = new Date().toISOString();
  for (const n of Array.isArray(list) ? list : []) {
    if (!n?.id || !n.title || !n.date || !farms.has(n.farmId)) continue;
    const note = { id: n.id, farmId: n.farmId, title: n.title, date: n.date, time: n.time || "07:00", createdAt: now };
    await db.runAsync("INSERT OR IGNORE INTO notes (id,farm_id,title,date,time,created_at) VALUES (?,?,?,?,?,?)", note.id, note.farmId, note.title, note.date, note.time, now);
    if (!farms.get(n.farmId)) await db.runAsync("INSERT INTO sync_outbox (table_name, record_id, op, payload, created_at) VALUES ('notes',?,'insert',?,?)", note.id, JSON.stringify(note), now);
  }
  await db.runAsync("DELETE FROM prefs WHERE key = 'agenda_notes'");
}

/** The version a database that is up to date has. The widgets check it: they never change the tables. */
export const SCHEMA_VERSION = STEPS.length;

/**
 * Runs before the app renders (SQLiteProvider onInit). Each version is one transaction that also saves its number: if
 * the phone turns off in the middle, that version is undone whole and starts again the next time the app opens.
 */
export async function migrate(db: SQLiteDatabase) {
  const version = (await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version"))?.user_version ?? 0;
  // These two can't change inside a transaction.
  if (version === 0) await db.execAsync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  for (let v = version; v < STEPS.length; v++) {
    await db.withTransactionAsync(async () => {
      await STEPS[v]!(db);
      await db.execAsync(`PRAGMA user_version = ${v + 1}`);
    });
  }
}
