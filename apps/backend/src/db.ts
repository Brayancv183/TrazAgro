import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { DEFAULT_OFFERS } from "@trazagro/shared";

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
  // A connection that drops while it is idle (Neon sleeps, a network cut) arrives here. Without a listener Node ends the
  // whole server; the pool already threw that connection away and opens another on the next query.
  pool.on("error", (e) => console.error("Se perdió una conexión con la base:", e.message));
  const wrap = (c: pg.Pool | pg.PoolClient): Db => ({
    query: async (sql, params) => (await c.query(sql, params as unknown[])).rows,
    tx: async (fn) => {
      const client = await pool.connect();
      let broken: Error | undefined;
      const lost = (e: Error) => { broken = e; };
      client.on("error", lost);
      try {
        await client.query("BEGIN");
        const out = await fn(wrap(client));
        await client.query("COMMIT");
        return out;
      } catch (e) {
        // If the connection is gone, so is the transaction: report the first error and don't reuse the connection.
        await client.query("ROLLBACK").catch(lost);
        throw e;
      } finally {
        client.off("error", lost);
        client.release(broken);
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
  // Papers of an animal (certificado de pureza…) and the shared Papelera: a deleted photo waits TRASH_DAYS days.
  await db.query("ALTER TABLE photos ADD COLUMN IF NOT EXISTS doc text");
  await db.query("ALTER TABLE photos ADD COLUMN IF NOT EXISTS deleted_at timestamptz");
  await db.query("ALTER TABLE photos ADD COLUMN IF NOT EXISTS deleted_by uuid");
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
  // Free days won by inviting that wait because the plan had no end date to extend (referrals.ts).
  await db.query("ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS saved_days int NOT NULL DEFAULT 0");
  // VetConecta questions answered, for the monthly quota of each plan (vet.ts).
  await db.query(`CREATE TABLE IF NOT EXISTS vet_questions (
    user_id uuid NOT NULL REFERENCES users(id),
    asked_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS vet_questions_user ON vet_questions (user_id, asked_at)");
  // Raising it ends every session of the account ("Cerrar sesión en todos los celulares").
  await db.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version int NOT NULL DEFAULT 0");
  // «Invita a un vecino» (referrals.ts): each account's code, and who invited whom.
  await db.query(`CREATE TABLE IF NOT EXISTS referral_codes (
    user_id uuid PRIMARY KEY REFERENCES users(id),
    code text UNIQUE NOT NULL
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS referrals (
    invitee uuid PRIMARY KEY REFERENCES users(id),
    inviter uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    rewarded_at timestamptz,
    inviter_paid boolean NOT NULL DEFAULT false
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS referrals_inviter ON referrals (inviter)");
  // Phones (as an HMAC tag, never the number) that already entered a code or already earned their free month. They
  // outlive the account on purpose: deleting it and coming back must not give another code or another month.
  await db.query(`CREATE TABLE IF NOT EXISTS referral_used_phones (phone_tag text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now())`);
  await db.query(`CREATE TABLE IF NOT EXISTS referral_earned (phone_tag text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now())`);
  // Read-only links to an animal's ficha (share.ts).
  await db.query(`CREATE TABLE IF NOT EXISTS share_links (
    token text PRIMARY KEY,
    farm_id text NOT NULL,
    animal_id text NOT NULL,
    created_by uuid NOT NULL REFERENCES users(id),
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  // Farms their owner deleted (members.ts): a phone that still has one must not upload it again.
  await db.query(`CREATE TABLE IF NOT EXISTS deleted_farms (
    farm_id text PRIMARY KEY,
    owner uuid NOT NULL,
    deleted_at timestamptz NOT NULL DEFAULT now()
  )`);
  await migrateTeam(db);
  await migrateStorage(db);
  await migrateAdmin(db);
}

/** «Quién anotó», invitations, farms changing hands, store orders and alerts read (members.ts, orders.ts, sync.ts). */
async function migrateTeam(db: Db) {
  // Everyone who has written on a farm, so their name still shows when they are no longer in the team.
  await db.query(`CREATE TABLE IF NOT EXISTS farm_people (
    farm_id text NOT NULL,
    user_id uuid NOT NULL,
    PRIMARY KEY (farm_id, user_id)
  )`);
  // Invited and not answered yet. The person joins the farm only when they accept.
  await db.query(`CREATE TABLE IF NOT EXISTS farm_invites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    farm_id text NOT NULL,
    phone text NOT NULL,
    full_name text,
    role text NOT NULL,
    invited_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (farm_id, phone)
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS farm_invites_phone ON farm_invites (phone)");
  // The owner is passing the farm to someone who hasn't accepted yet: one at a time per farm.
  await db.query(`CREATE TABLE IF NOT EXISTS farm_handovers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    farm_id text UNIQUE NOT NULL,
    from_user uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_phone text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS farm_handovers_phone ON farm_handovers (to_phone)");
  await db.query(`CREATE TABLE IF NOT EXISTS alert_reads (
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    farm_id text NOT NULL,
    ids jsonb NOT NULL DEFAULT '[]',
    PRIMARY KEY (user_id, farm_id)
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS orders (
    id text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    farm_id text,
    farm_name text,
    place text,
    lines jsonb NOT NULL DEFAULT '[]',
    quoted jsonb NOT NULL DEFAULT '[]',
    status text NOT NULL DEFAULT 'nuevo',
    note text,
    received_on text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS orders_status ON orders (status, created_at DESC)");
  await db.query("CREATE INDEX IF NOT EXISTS orders_farm ON orders (farm_id)");
}

/** Photos kept in object storage (storage.ts): `stored` is the file's name there and `data` stays empty. */
async function migrateStorage(db: Db) {
  await db.query("ALTER TABLE photos ALTER COLUMN data DROP NOT NULL");
  await db.query("ALTER TABLE photos ADD COLUMN IF NOT EXISTS stored text");
  // Whatever deletes a photo (Papelera, a farm, an account) leaves its file here, to be erased from the storage too.
  await db.query("CREATE TABLE IF NOT EXISTS storage_gone (stored text PRIMARY KEY)");
  await db.query(`CREATE OR REPLACE FUNCTION photo_gone() RETURNS trigger AS $$
    BEGIN
      IF OLD.stored IS NOT NULL THEN INSERT INTO storage_gone (stored) VALUES (OLD.stored) ON CONFLICT DO NOTHING; END IF;
      RETURN OLD;
    END $$ LANGUAGE plpgsql`);
  await db.query("DROP TRIGGER IF EXISTS photo_gone ON photos");
  await db.query("CREATE TRIGGER photo_gone AFTER DELETE ON photos FOR EACH ROW EXECUTE FUNCTION photo_gone()");
}

/** Tables of the admin panel (admin.ts) and the published offers (offers.ts). */
async function migrateAdmin(db: Db) {
  // Last time the account talked to the server (updated at most once an hour, app.ts): "activo" in the panel.
  await db.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at timestamptz");
  // People allowed in the panel come from ADMIN_PHONES; this keeps their authenticator key and sessions.
  await db.query(`CREATE TABLE IF NOT EXISTS admin_users (
    phone text PRIMARY KEY,
    totp_secret text,
    totp_on boolean NOT NULL DEFAULT false,
    totp_last_step bigint NOT NULL DEFAULT 0,
    token_version int NOT NULL DEFAULT 0,
    last_login timestamptz
  )`);
  // Everything done or looked at in the panel: who, what, on whom and when (Ley 1581: who saw which data).
  await db.query(`CREATE TABLE IF NOT EXISTS admin_audit (
    id bigserial PRIMARY KEY,
    admin_phone text NOT NULL,
    action text NOT NULL,
    target text,
    detail jsonb,
    ip text,
    at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS admin_audit_at ON admin_audit (at DESC)");
  // CRM of each account: stage, source, next contact and tags. No row = stage worked out from the plan.
  await db.query(`CREATE TABLE IF NOT EXISTS crm (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    stage text,
    source text,
    next_contact date,
    tags jsonb NOT NULL DEFAULT '[]',
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  // Prospects without an account yet (feria, referrals, comités).
  await db.query(`CREATE TABLE IF NOT EXISTS leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    phone text,
    place text,
    source text NOT NULL DEFAULT 'feria',
    stage text NOT NULL DEFAULT 'prospecto',
    animals int,
    next_contact date,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS leads_phone ON leads (phone)");
  // History of a client or a prospect: notes, calls, WhatsApp, visits and support cases (open until resolved).
  await db.query(`CREATE TABLE IF NOT EXISTS crm_notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    lead_id uuid REFERENCES leads(id) ON DELETE CASCADE,
    kind text NOT NULL,
    text text NOT NULL,
    resolved boolean,
    admin_phone text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS crm_notes_user ON crm_notes (user_id, created_at DESC)");
  await db.query("CREATE INDEX IF NOT EXISTS crm_notes_lead ON crm_notes (lead_id, created_at DESC)");
  // Review of a vet's license in the panel.
  await db.query("ALTER TABLE vets ADD COLUMN IF NOT EXISTS reviewed_at timestamptz");
  await db.query("ALTER TABLE vets ADD COLUMN IF NOT EXISTS review_note text");
  // Offers the app shows (offers.ts), published from the panel.
  await db.query(`CREATE TABLE IF NOT EXISTS offers (
    id text PRIMARY KEY,
    data jsonb NOT NULL,
    active boolean NOT NULL DEFAULT true,
    position int NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by text
  )`);
  const [{ n } = { n: 0 }] = await db.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM offers");
  if (!n) {
    for (const [i, o] of DEFAULT_OFFERS.entries()) {
      await db.query("INSERT INTO offers (id, data, position) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [o.id, JSON.stringify(o), i]);
    }
  }
}
