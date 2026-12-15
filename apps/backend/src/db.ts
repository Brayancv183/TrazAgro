import pg from "pg";
import { PGlite } from "@electric-sql/pglite";

/** Minimal SQL interface so the same code runs on real Postgres and on embedded PGlite. */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Runs `fn` inside a transaction; the callback gets a Db bound to it. */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Production: a Postgres connection pool (Neon). */
export function postgresDb(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  const wrap = (c: pg.Pool | pg.PoolClient): Db => ({
    query: async (sql, params) => (await c.query(sql, params as unknown[])).rows,
    tx: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const out = await fn(wrap(client));
        await client.query("COMMIT");
        return out;
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  });
  return wrap(pool);
}

/** Development and tests: Postgres compiled to WebAssembly, in memory or in a folder. */
export async function embeddedDb(dataDir?: string): Promise<Db> {
  const pgl = await PGlite.create(dataDir);
  const wrap = (c: Pick<PGlite, "query">): Db => ({
    query: async (sql, params) => (await c.query(sql, params as unknown[])).rows as never[],
    tx: (fn) => pgl.transaction((t) => fn(wrap(t))),
    close: () => pgl.close(),
  });
  return wrap(pgl);
}

export async function migrate(db: Db) {
  await db.query(`CREATE TABLE IF NOT EXISTS users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    phone text UNIQUE NOT NULL,
    full_name text,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS otp_codes (
    phone text PRIMARY KEY,
    code_hash text NOT NULL,
    expires_at timestamptz NOT NULL,
    attempts int NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS farm_members (
    farm_id text NOT NULL,
    user_id uuid NOT NULL REFERENCES users(id),
    role text NOT NULL,
    PRIMARY KEY (farm_id, user_id)
  )`);
  await db.query("CREATE SEQUENCE IF NOT EXISTS change_seq");
  // Every synced record, stored as the app sends it. `seq` orders changes for incremental pulls.
  await db.query(`CREATE TABLE IF NOT EXISTS records (
    table_name text NOT NULL,
    id text NOT NULL,
    farm_id text NOT NULL,
    payload jsonb NOT NULL,
    seq bigint NOT NULL DEFAULT nextval('change_seq'),
    received_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (table_name, id)
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS records_farm_seq ON records (farm_id, seq)");
  // Device that sent the current version, so its own pull can skip it (it already has it).
  await db.query("ALTER TABLE records ADD COLUMN IF NOT EXISTS origin text");
  // Veterinarians listed in "Veterinarios cerca" (vets.ts). One listing per user; visible once verified.
  await db.query(`CREATE TABLE IF NOT EXISTS vets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid UNIQUE NOT NULL REFERENCES users(id),
    name text NOT NULL,
    license text NOT NULL,
    phone text NOT NULL,
    municipality text NOT NULL,
    department text NOT NULL,
    services jsonb NOT NULL DEFAULT '[]',
    verified boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  // Photos backed up from the phones (photos.ts). Base64 in the database for the pilot.
  await db.query(`CREATE TABLE IF NOT EXISTS photos (
    id text PRIMARY KEY,
    farm_id text NOT NULL,
    animal_id text,
    event_id text,
    product_id text,
    note text,
    created_at text NOT NULL,
    mime text NOT NULL DEFAULT 'image/jpeg',
    data text NOT NULL,
    uploaded_by uuid REFERENCES users(id),
    received_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS photos_farm ON photos (farm_id)");
  // Receipts of Costos movements (Foto del recibo).
  await db.query("ALTER TABLE photos ADD COLUMN IF NOT EXISTS movement_id text");
  // Animals passed to another user when sold (transfers.ts).
  await db.query(`CREATE TABLE IF NOT EXISTS transfers (
    id uuid PRIMARY KEY,
    from_user uuid NOT NULL REFERENCES users(id),
    from_farm text NOT NULL,
    from_farm_name text NOT NULL,
    animal_id text NOT NULL,
    to_phone text NOT NULL,
    price integer,
    payload jsonb NOT NULL,
    status text NOT NULL DEFAULT 'pendiente',
    accepted_farm text,
    accepted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  // Every SMS code sent, for the daily caps per number and for the whole service (auth.ts).
  await db.query(`CREATE TABLE IF NOT EXISTS sms_log (
    phone text NOT NULL,
    sent_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS sms_log_sent ON sms_log (sent_at)");
  await db.query("CREATE INDEX IF NOT EXISTS sms_log_phone ON sms_log (phone, sent_at)");
  // Plan of each account, the source of truth for limits (plans.ts). No row = Gratis.
  await db.query(`CREATE TABLE IF NOT EXISTS subscriptions (
    user_id uuid PRIMARY KEY REFERENCES users(id),
    plan text NOT NULL DEFAULT 'gratis',
    until date,
    trial_plan text,
    trial_until date,
    trial_used boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  // VetConecta questions answered, for the monthly quota of each plan (vet.ts).
  await db.query(`CREATE TABLE IF NOT EXISTS vet_questions (
    user_id uuid NOT NULL REFERENCES users(id),
    asked_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS vet_questions_user ON vet_questions (user_id, asked_at)");
  // Raising it ends every session of the account ("Cerrar sesión en todos los celulares").
  await db.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version int NOT NULL DEFAULT 0");
  // Read-only links to an animal's ficha (share.ts).
  await db.query(`CREATE TABLE IF NOT EXISTS share_links (
    token text PRIMARY KEY,
    farm_id text NOT NULL,
    animal_id text NOT NULL,
    created_by uuid NOT NULL REFERENCES users(id),
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
}
