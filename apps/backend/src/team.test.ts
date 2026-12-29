import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PullResponse, PushResponse, SyncChange } from "@trazagro/shared";
import { buildApp } from "./app";
import type { SmsSender } from "./auth";
import { embeddedDb, migrate, type Db } from "./db";
import { movePhotos, signV4, storeFromEnv, sweepStorage, type PhotoStore } from "./storage";
import { codeAt, STEP_MS } from "./totp";

let db: Db;
let app: FastifyInstance;
const sms: SmsSender = { delivers: false, send: async () => undefined };
const files = new Map<string, Buffer>();
const store: PhotoStore = {
  put: async (k, b) => { files.set(k, b); },
  get: async (k) => files.get(k) ?? Promise.reject(new Error("no está")),
  del: async (k) => { files.delete(k); },
};
const ADMIN = "3000000001", SALES = "3000000002", HELP = "3000000003";

beforeEach(async () => {
  files.clear();
  db = await embeddedDb();
  await migrate(db);
  app = await buildApp({ db, sms, jwtSecret: "test-secret", photoStore: store, adminPhones: [ADMIN, `${SALES}:ventas`, `${HELP}:soporte`, "3000000004:jefe"] });
});
afterEach(async () => { await app.close(); await db.close(); });

const full = (p: string) => `+57${p}`;
async function code(phone: string) {
  await db.query("DELETE FROM otp_codes WHERE phone = $1", [full(phone)]);
  return (await app.inject({ method: "POST", url: "/auth/otp/request", payload: { phone } })).json().devCode as string;
}
async function login(phone: string) {
  const res = (await app.inject({ method: "POST", url: "/auth/otp/verify", payload: { phone, code: await code(phone) } })).json() as { token: string; user: { id: string } };
  return { id: res.user.id, call: async (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) => app.inject({ method, url, payload, headers: { authorization: `Bearer ${res.token}` } }) };
}
type User = Awaited<ReturnType<typeof login>>;
const at = "2026-12-01T10:00:00Z";
const push = async (u: User, ...changes: SyncChange[]) => (await u.call("POST", "/sync/push", { changes })).json() as PushResponse;
const pull = async (u: User, v = 2) => ((await u.call("GET", `/sync/pull?since=0&v=${v}`)).json() as PullResponse).changes;
const farm = (id: string): SyncChange => ({ table: "farms", id, payload: { id, name: "La Esperanza", municipality: "Neiva", department: "Huila", createdAt: at, updatedAt: at } });
const animal = (id: string): SyncChange => ({ table: "animals", id, payload: { id, farmId: "f1", name: id, sex: "hembra", birthDate: "2022-01-01", origin: "nacido", status: "activo", createdAt: at, updatedAt: at } });
const event = (id: string, extra: object = {}): SyncChange => ({ table: "events", id, payload: { id, farmId: "f1", animalId: "a1", type: "nota", date: "2026-12-01", createdAt: at, ...extra } });
const note = (id: string, extra: object = {}): SyncChange => ({ table: "notes", id, payload: { id, farmId: "f1", title: "Comprar sal", date: "2026-12-20", time: "07:00", createdAt: at, ...extra } });
const plan = (u: User, p: string) => db.query("INSERT INTO subscriptions (user_id, plan, trial_used) VALUES ($1, $2, true) ON CONFLICT (user_id) DO UPDATE SET plan = $2", [u.id, p]);
const invites = async (u: User) => (await u.call("GET", "/me/invites")).json() as { id: string; kind: string; farmName: string; role: string }[];

/** An owner with a farm and a cowhand who accepted. */
async function farmWithTeam() {
  const owner = await login("3001112233");
  await push(owner, farm("f1"), animal("a1"));
  await plan(owner, "esencial");
  await owner.call("POST", "/farms/f1/members", { phone: "3105550000", role: "vaquero", fullName: "Pedro Ruiz" });
  const cowhand = await login("3105550000");
  await cowhand.call("POST", `/me/invites/${(await invites(cowhand))[0]!.id}/accept`);
  return { owner, cowhand };
}

describe("el plan de una finca ajena", () => {
  const plans = async (u: User) => (await u.call("GET", "/me/farm-plans")).json() as { farmId: string; owner?: string; plan: string; trial?: { until: string }; room: number | null }[];
  it("is the owner's: what the worker buys doesn't change the farm", async () => {
    const { owner, cowhand } = await farmWithTeam();
    await owner.call("PATCH", "/me", { fullName: "José Pérez" });
    expect(await plans(owner)).toEqual([]);
    expect(await plans(cowhand)).toEqual([{ farmId: "f1", owner: "José Pérez", plan: "esencial", room: 99 }]);

    await plan(owner, "gratis");
    await plan(cowhand, "pro");
    expect(await plans(cowhand)).toEqual([{ farmId: "f1", owner: "José Pérez", plan: "gratis", room: 24 }]);
    expect((await owner.call("POST", "/farms/f1/members", { phone: "3105550009", role: "vaquero" })).statusCode).toBe(402);
  });

  it("only administrators see the owner's trial, also once it ended; the room counts the trial still to come", async () => {
    const { owner, cowhand } = await farmWithTeam();
    await db.query("UPDATE subscriptions SET plan = 'gratis', trial_plan = 'esencial', trial_until = '2026-01-31' WHERE user_id = $1", [owner.id]);
    expect((await plans(cowhand))[0]!.trial).toBeUndefined();
    await owner.call("PATCH", `/farms/f1/members/${cowhand.id}`, { role: "administrador" });
    expect((await plans(cowhand))[0]).toMatchObject({ plan: "gratis", trial: { until: "2026-01-31" }, room: 24 });
    await db.query("DELETE FROM subscriptions WHERE user_id = $1", [owner.id]);
    expect((await plans(cowhand))[0]).toMatchObject({ plan: "gratis", room: 99 });
  });
});

describe("quién anotó", () => {
  it("the server signs each record with whoever sent it first, and a correction doesn't change the author", async () => {
    const { owner, cowhand } = await farmWithTeam();
    // The cowhand's phone can't sign for the owner.
    await push(cowhand, event("e1", { createdBy: owner.id }));
    await push(owner, event("e1", { notes: "corregida", createdBy: owner.id, updatedAt: "2026-12-02T10:00:00Z" }));
    const e1 = (await pull(owner)).find((c) => c.id === "e1")!.payload;
    expect(e1).toMatchObject({ notes: "corregida", createdBy: cowhand.id });

    // The name stays available after leaving the team; the owner's phone uploading everything again keeps the author.
    await cowhand.call("POST", "/farms/f1/leave");
    await push(owner, event("e2", { createdBy: cowhand.id }));
    expect((await pull(owner)).find((c) => c.id === "e2")!.payload.createdBy).toBe(cowhand.id);
    const people = (await owner.call("GET", "/me/people")).json();
    expect(people.me).toBe(owner.id);
    expect(people.farms.f1).toContainEqual({ id: cowhand.id, name: "Pedro Ruiz" });
    expect((await cowhand.call("GET", "/me/people")).json().farms).toEqual({});
  });

  it("the same record sent twice is not a conflict even without the author", async () => {
    const { owner } = await farmWithTeam();
    await push(owner, event("e1"));
    expect((await push(owner, event("e1"))).conflicts).toBeUndefined();
  });
});

describe("recordatorios", () => {
  it("a personal one only reaches its owner's phones, a shared one the team, and old apps get none", async () => {
    const { owner, cowhand } = await farmWithTeam();
    await push(owner, note("n1"), note("n2", { shared: true }));
    const ids = async (u: User, v?: number) => (await pull(u, v)).filter((c) => c.table === "notes").map((c) => c.id);
    expect(await ids(owner)).toEqual(["n1", "n2"]);
    expect(await ids(cowhand)).toEqual(["n2"]);
    expect(await ids(owner, 1)).toEqual([]);
    // Nobody changes (or gets to see through a conflict) a reminder that isn't theirs.
    const res = await push(cowhand, note("n1", { title: "x" }), note("n2", { shared: true, deleted: true, updatedAt: "2026-12-05T10:00:00Z" }));
    expect(res.accepted).toEqual([]);
    expect(res.rejected.map((r) => r.reason)).toEqual(["Ese recordatorio es de otra persona", "Ese recordatorio es de otra persona"]);
    expect(res.conflicts).toBeUndefined();
  });
});

describe("equipo", () => {
  it("the invited person joins only after accepting, and can say no or leave", async () => {
    const owner = await login("3001112233");
    await push(owner, farm("f1"));
    await plan(owner, "esencial");
    const guest = await login("3105550000");
    const invite = (role = "vaquero") => owner.call("POST", "/farms/f1/members", { phone: "310 555 0000", role });
    expect((await invite()).json()).toEqual({ ok: true, pending: true });
    expect((await guest.call("GET", "/me/farms")).json()).toEqual([]);
    expect((await owner.call("GET", "/farms/f1/invites")).json()).toMatchObject([{ phone: "+573105550000", role: "vaquero" }]);

    const [first] = await invites(guest);
    expect(first).toMatchObject({ kind: "equipo", farmName: "La Esperanza", role: "vaquero" });
    // Someone else can't answer it.
    const stranger = await login("3209990000");
    expect((await stranger.call("POST", `/me/invites/${first!.id}/accept`)).statusCode).toBe(404);
    await guest.call("POST", `/me/invites/${first!.id}/reject`);
    expect(await invites(guest)).toEqual([]);

    // Inviting again with another role leaves a single invitation, with the last role.
    await invite();
    await invite("tecnico");
    expect(await invites(guest)).toHaveLength(1);
    await guest.call("POST", `/me/invites/${(await invites(guest))[0]!.id}/accept`);
    expect((await guest.call("GET", "/me/farms")).json()).toEqual([{ farmId: "f1", role: "tecnico" }]);
    expect((await invite()).statusCode).toBe(409);

    expect((await owner.call("POST", "/farms/f1/leave")).statusCode).toBe(403);
    expect((await guest.call("POST", "/farms/f1/leave")).statusCode).toBe(200);
    expect((await guest.call("GET", "/me/farms")).json()).toEqual([]);
  });

  it("an invitation of someone who no longer manages the farm is worth nothing", async () => {
    const owner = await login("3001112233");
    await push(owner, farm("f1"));
    await plan(owner, "esencial");
    await owner.call("POST", "/farms/f1/members", { phone: "3105550000", role: "administrador" });
    const admin = await login("3105550000");
    await admin.call("POST", `/me/invites/${(await invites(admin))[0]!.id}/accept`);
    await admin.call("POST", "/farms/f1/members", { phone: "3209990000", role: "vaquero" });
    await owner.call("DELETE", `/farms/f1/members/${admin.id}`);
    const guest = await login("3209990000");
    expect((await guest.call("POST", `/me/invites/${(await invites(guest))[0]!.id}/accept`)).statusCode).toBe(404);
  });

  it("a farm changes owner only with the SMS code of both, if it fits the new owner's plan", async () => {
    const { owner, cowhand } = await farmWithTeam();
    expect((await cowhand.call("POST", "/farms/f1/handover", { phone: "3209990000", code: "123456" })).statusCode).toBe(403);
    await code("3001112233");
    expect((await owner.call("POST", "/farms/f1/handover", { phone: "3105550000", code: "000000" })).statusCode).toBe(400);
    expect((await owner.call("POST", "/farms/f1/handover", { phone: "3105550000", code: await code("3001112233") })).statusCode).toBe(200);

    const [offer] = await invites(cowhand);
    expect(offer).toMatchObject({ kind: "dueno", role: "dueno" });
    expect((await cowhand.call("POST", `/me/invites/${offer!.id}/accept`)).statusCode).toBe(400);
    // Gratis allows one farm: with another one of their own there is no room, and the code isn't used up.
    await push(cowhand, farm("f9"));
    const mine = await code("3105550000");
    expect((await cowhand.call("POST", `/me/invites/${offer!.id}/accept`, { code: mine })).statusCode).toBe(403);
    await plan(cowhand, "pro");
    expect((await cowhand.call("POST", `/me/invites/${offer!.id}/accept`, { code: mine })).statusCode).toBe(200);
    expect((await cowhand.call("GET", "/me/farms")).json()).toContainEqual({ farmId: "f1", role: "dueno" });
    expect((await owner.call("GET", "/me/farms")).json()).toEqual([{ farmId: "f1", role: "administrador" }]);
    expect(await db.query("SELECT 1 FROM farm_members WHERE farm_id = 'f1' AND role = 'dueno'")).toHaveLength(1);
  });
});

describe("alertas leídas", () => {
  it("add up between the phones of one person and nobody else's", async () => {
    const { owner, cowhand } = await farmWithTeam();
    const reads = async (u: User, ids: string[]) => (await u.call("POST", "/me/reads", { farms: { f1: ids, ajena: ["x"] } })).json().farms;
    await reads(owner, ["arete:a1"]);
    expect(await reads(owner, ["pesaje:a1"])).toEqual({ f1: ["arete:a1", "pesaje:a1"] });
    expect(await reads(cowhand, [])).toEqual({ f1: [] });
  });
});

const line = { id: "rfid", name: "Aretes RFID", qty: 10, unitPrice: 9000, kind: "herramienta", unit: "par" };
const order = (id: string, extra: object = {}) => ({ id, farmId: "f1", farmName: "La Esperanza", place: "Neiva, Huila", lines: [line], quoted: ["Lector"], ...extra });

async function panel(phone: string) {
  const step = (await app.inject({ method: "POST", url: "/admin/auth/verify", payload: { phone, code: await code(phone) } })).json();
  const { token } = (await app.inject({ method: "POST", url: "/admin/auth/totp", payload: { ticket: step.ticket, code: codeAt(step.enroll.secret, Math.floor(Date.now() / STEP_MS)) } })).json();
  return async (method: "GET" | "PATCH", url: string, payload?: object) => app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });
}

describe("pedidos de la Tienda", () => {
  it("arrive once, move from the panel and enter the inventory once", async () => {
    const { owner, cowhand } = await farmWithTeam();
    expect((await owner.call("POST", "/orders", order("pedido-1"))).json()).toMatchObject({ status: "nuevo", farmId: "f1" });
    await owner.call("POST", "/orders", order("pedido-1"));
    expect((await cowhand.call("POST", "/orders", order("pedido-2"))).statusCode).toBe(403);
    expect((await cowhand.call("POST", "/orders", order("pedido-1", { farmId: undefined }))).statusCode).toBe(409);
    expect((await cowhand.call("GET", "/orders")).json()).toEqual([]);

    const sales = await panel(SALES);
    const list = (await sales("GET", "/admin/orders?status=nuevo&q=esperanza")).json();
    expect(list).toMatchObject({ total: 1, rows: [{ id: "pedido-1", phone: "+573001112233", farmName: "La Esperanza" }] });
    expect((await sales("GET", "/admin/orders?q=%25")).json().total).toBe(0);
    await sales("PATCH", "/admin/orders/pedido-1", { status: "cotizado", note: "Llega el jueves" });
    expect((await owner.call("GET", "/orders")).json()).toMatchObject([{ status: "cotizado", note: "Llega el jueves" }]);
    expect((await owner.call("POST", "/orders/pedido-1/received", { date: "2026-12-20" })).statusCode).toBe(200);
    expect((await owner.call("POST", "/orders/pedido-1/received", { date: "2026-12-21" })).statusCode).toBe(409);
  });
});

describe("roles del panel", () => {
  it("each person reaches only their sections, checked by the server; an unknown role gets no access", async () => {
    const sales = await panel(SALES), help = await panel(HELP), admin = await panel(ADMIN);
    const ok = async (call: typeof sales, url: string) => (await call("GET", url)).statusCode;
    expect((await sales("GET", "/admin/me")).json()).toMatchObject({ role: "ventas" });
    expect([await ok(sales, "/admin/orders"), await ok(sales, "/admin/leads"), await ok(sales, "/admin/cases"), await ok(sales, "/admin/audit"), await ok(sales, "/admin/clients.csv")]).toEqual([200, 200, 403, 403, 403]);
    expect([await ok(help, "/admin/orders"), await ok(help, "/admin/cases"), await ok(help, "/admin/vets"), await ok(help, "/admin/leads")]).toEqual([403, 200, 200, 403]);
    const client = await login("3154440099");
    expect((await sales("PATCH", `/admin/clients/${client.id}/plan`, { plan: "pro", until: null })).statusCode).toBe(403);
    expect((await admin("PATCH", `/admin/clients/${client.id}/plan`, { plan: "pro", until: null })).statusCode).toBe(200);
    expect((await sales("GET", "/admin/stats")).json().mrr).toBeUndefined();
    expect((await admin("GET", "/admin/stats")).json().mrr).toBeGreaterThan(0);
    expect((await app.inject({ method: "POST", url: "/admin/auth/verify", payload: { phone: "3000000004", code: await code("3000000004") } })).statusCode).toBe(403);
  });

  it("long lists come 50 at a time", async () => {
    await db.query("INSERT INTO leads (name) SELECT 'Prospecto ' || n FROM generate_series(1, 60) n");
    const admin = await panel(ADMIN);
    const page = async (p: number) => (await admin("GET", `/admin/leads?page=${p}`)).json();
    expect(await page(0)).toMatchObject({ total: 60 });
    expect((await page(0)).rows).toHaveLength(50);
    expect((await page(1)).rows).toHaveLength(10);
  });
});

describe("fotos en el almacenamiento", () => {
  const base64 = Buffer.from("una foto de prueba").toString("base64");
  const photo = (id: string) => ({ id, farmId: "f1", animalId: "a1", createdAt: at, base64 });

  it("keeps the bytes out of the database and erases them with the farm", async () => {
    const { owner } = await farmWithTeam();
    expect((await owner.call("POST", "/photos", photo("p1"))).statusCode).toBe(200);
    expect(await db.query("SELECT data, stored IS NOT NULL AS there FROM photos")).toEqual([{ data: null, there: true }]);
    expect((await owner.call("GET", "/photos/p1")).json().base64).toBe(base64);
    await owner.call("DELETE", "/farms/f1");
    expect(files.size).toBe(1);
    expect(await sweepStorage(db, store)).toBe(1);
    expect(files.size).toBe(0);
  });

  it("moves the photos that were already in the database", async () => {
    const { owner } = await farmWithTeam();
    await db.query("INSERT INTO photos (id, farm_id, animal_id, created_at, data) VALUES ('vieja', 'f1', 'a1', $1, $2)", [at, base64]);
    expect(await movePhotos(db, store)).toBe(1);
    expect((await owner.call("GET", "/photos/vieja")).json().base64).toBe(base64);
    expect(await movePhotos(db, store)).toBe(0);
  });

  it("signs requests like the example in Amazon's documentation and refuses a half configuration", () => {
    const h = signV4({ endpoint: "https://examplebucket.s3.amazonaws.com", bucket: "examplebucket", accessKey: "AKIAIOSFODNN7EXAMPLE", secretKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1" },
      "GET", "/test.txt", undefined, { range: "bytes=0-9" }, new Date("2013-05-24T00:00:00Z"));
    expect(h.authorization).toContain("Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
    expect(storeFromEnv({} as NodeJS.ProcessEnv)).toBeUndefined();
    expect(() => storeFromEnv({ PHOTOS_S3_BUCKET: "x" } as unknown as NodeJS.ProcessEnv)).toThrow("van juntos");
  });
});
