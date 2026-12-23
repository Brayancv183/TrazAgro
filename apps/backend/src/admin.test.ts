import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { DEFAULT_OFFERS, type SyncChange } from "@trazagro/shared";
import { buildApp } from "./app";
import type { SmsSender } from "./auth";
import { embeddedDb, migrate, type Db } from "./db";
import { codeAt, matchStep, seal, STEP_MS, unseal } from "./totp";

let db: Db;
let app: FastifyInstance;
const sms: SmsSender = { delivers: false, send: async () => undefined };
const ADMIN = "3001112233";

beforeEach(async () => {
  db = await embeddedDb();
  await migrate(db);
  app = await buildApp({ db, sms, jwtSecret: "test-secret", adminPhones: [ADMIN] });
});

afterEach(async () => {
  await app.close();
  await db.close();
});

const smsCode = async (phone: string) => (await app.inject({ method: "POST", url: "/auth/otp/request", payload: { phone } })).json().devCode as string;

async function login(phone: string) {
  const code = await smsCode(phone);
  const res = await app.inject({ method: "POST", url: "/auth/otp/verify", payload: { phone, code } });
  return res.json() as { token: string; user: { id: string } };
}

/** Clears the 1-minute wait between SMS codes, so a test can log in twice in a row. */
const forgetCode = (phone: string) => db.query("DELETE FROM otp_codes WHERE phone = $1", [`+57${phone}`]);

let secret = "";
async function adminLogin(step = Math.floor(Date.now() / STEP_MS)) {
  await forgetCode(ADMIN);
  const code = await smsCode(ADMIN);
  const first = await app.inject({ method: "POST", url: "/admin/auth/verify", payload: { phone: ADMIN, code } });
  expect(first.statusCode).toBe(200);
  const { ticket, enroll } = first.json();
  if (enroll) secret = enroll.secret;
  const res = await app.inject({ method: "POST", url: "/admin/auth/totp", payload: { ticket, code: codeAt(secret, step) } });
  return res;
}
const adminToken = async () => (await adminLogin()).json().token as string;
const as = (token: string) => ({ authorization: `Bearer ${token}` });

const push = (token: string, changes: SyncChange[]) => app.inject({ method: "POST", url: "/sync/push", headers: as(token), payload: { changes } });
const farm = (id: string): SyncChange => ({ table: "farms", id, payload: { id, name: "La Esperanza", municipality: "Montería", department: "Córdoba", createdAt: "2026-12-01T10:00:00Z", updatedAt: "2026-12-01T10:00:00Z" } });
const animal = (id: string, farmId: string): SyncChange =>
  ({ table: "animals", id, payload: { id, farmId, name: `Vaca ${id}`, sex: "hembra", birthDate: "2024-01-01", origin: "nacido", status: "activo", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" } });

describe("códigos de la app autenticadora", () => {
  it("matches the RFC 6238 example and keeps the key sealed", () => {
    const rfc = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890"
    expect(codeAt(rfc, 1)).toBe("287082");
    expect(matchStep(rfc, "287082", 59_000)).toBe(1);
    expect(matchStep(rfc, "287083", 59_000)).toBeUndefined();
    const sealed = seal(rfc, "k");
    expect(sealed).not.toContain(rfc);
    expect(unseal(sealed, "k")).toBe(rfc);
    expect(() => unseal(sealed, "otra")).toThrow();
  });
});

describe("entrar al panel", () => {
  it("needs a phone on the list, the SMS code and the authenticator; sessions don't mix with the app", async () => {
    // A farmer with a valid SMS code is not let in.
    const farmer = await login("3154440099");
    await forgetCode("3154440099");
    const other = await app.inject({ method: "POST", url: "/admin/auth/verify", payload: { phone: "3154440099", code: await smsCode("3154440099") } });
    expect(other.statusCode).toBe(403);
    // An app session can't open admin routes.
    expect((await app.inject({ method: "GET", url: "/admin/stats", headers: as(farmer.token) })).statusCode).toBe(401);

    // First time: a QR key; the first right code activates it.
    const step = Math.floor(Date.now() / STEP_MS);
    const ok = await adminLogin(step);
    expect(ok.statusCode).toBe(200);
    const token = ok.json().token;
    expect((await app.inject({ method: "GET", url: "/admin/me", headers: as(token) })).json().phone).toBe(`+57${ADMIN}`);
    // The same code can't be used twice; a wrong SMS code goes nowhere.
    expect((await adminLogin(step)).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/admin/auth/verify", payload: { phone: ADMIN, code: "000000" } })).statusCode).toBe(401);
    // An admin session is not an app account.
    expect((await app.inject({ method: "GET", url: "/me/farms", headers: as(token) })).statusCode).toBe(401);
    // A second login asks only for the code (no new QR).
    await forgetCode(ADMIN);
    const again = await app.inject({ method: "POST", url: "/admin/auth/verify", payload: { phone: ADMIN, code: await smsCode(ADMIN) } });
    expect(again.json().enroll).toBeUndefined();

    // Closing the sessions of the panel ends this one.
    expect((await app.inject({ method: "POST", url: "/admin/auth/logout", headers: as(token) })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/admin/me", headers: as(token) })).statusCode).toBe(401);
  });

  it("is closed when no phone is allowed", async () => {
    const closed = await buildApp({ db, sms, jwtSecret: "test-secret" });
    const code = await smsCode(ADMIN);
    expect((await closed.inject({ method: "POST", url: "/admin/auth/verify", payload: { phone: ADMIN, code } })).statusCode).toBe(403);
    await closed.close();
  });
});

describe("clientes (CRM)", () => {
  it("lists accounts with counts, follows them up, sets the plan by hand and records who looked", async () => {
    const owner = await login("3154440099");
    await push(owner.token, [farm("f1"), animal("a1", "f1"), animal("a2", "f1")]);
    const token = await adminToken();

    const list = await app.inject({ method: "GET", url: "/admin/clients?q=Montería", headers: as(token) });
    expect(list.json().total).toBe(1);
    const row = list.json().rows[0];
    expect(row).toMatchObject({ phone: "+573154440099", farms: 1, animals: 2, place: "Montería, Córdoba", stage: "nuevo", effective: "gratis" });

    // The file shows counts, never the animals themselves.
    const detail = await app.inject({ method: "GET", url: `/admin/clients/${row.id}`, headers: as(token) });
    expect(detail.json().farmsList[0]).toMatchObject({ name: "La Esperanza", animals: 2, members: 1, role: "dueno" });
    expect(JSON.stringify(detail.json())).not.toContain("Vaca a1");

    await app.inject({ method: "PATCH", url: `/admin/clients/${row.id}/crm`, headers: as(token), payload: { stage: "contactado", source: "feria", nextContact: "2026-01-01", tags: ["leche"] } });
    const follow = await app.inject({ method: "GET", url: "/admin/followups", headers: as(token) });
    expect(follow.json()[0]).toMatchObject({ type: "client", id: row.id });

    // Plan paid by transfer: the app sees it and the limits follow it.
    const plan = await app.inject({ method: "PATCH", url: `/admin/clients/${row.id}/plan`, headers: as(token), payload: { plan: "pro", until: "2099-01-31" } });
    expect(plan.statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/me/plan", headers: as(owner.token) })).json().effective).toBe("pro");
    const stats = (await app.inject({ method: "GET", url: "/admin/stats", headers: as(token) })).json();
    expect(stats).toMatchObject({ users: 1, farms: 1, animals: 2, mrr: 99900 });
    expect(stats.plans.pro).toBe(1);
    expect(stats.weekly).toHaveLength(12);

    // A support case stays open until it is resolved.
    const note = (await app.inject({ method: "POST", url: `/admin/clients/${row.id}/notes`, headers: as(token), payload: { kind: "soporte", text: "No le sincroniza" } })).json();
    expect((await app.inject({ method: "GET", url: "/admin/cases", headers: as(token) })).json().rows).toHaveLength(1);
    await app.inject({ method: "PATCH", url: `/admin/notes/${note.id}`, headers: as(token), payload: { resolved: true } });
    expect((await app.inject({ method: "GET", url: "/admin/cases", headers: as(token) })).json().rows).toHaveLength(0);

    // Ending the client's sessions (stolen phone).
    await app.inject({ method: "POST", url: `/admin/clients/${row.id}/logout`, headers: as(token) });
    expect((await app.inject({ method: "GET", url: "/me/farms", headers: as(owner.token) })).statusCode).toBe(401);

    const csv = await app.inject({ method: "GET", url: "/admin/clients.csv", headers: as(token) });
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.body).toContain("+573154440099");

    const audit = (await app.inject({ method: "GET", url: "/admin/audit", headers: as(token) })).json().map((a: { action: string }) => a.action);
    expect(audit).toEqual(expect.arrayContaining(["vio la ficha de un cliente", "cambió el plan de un cliente", "cerró las sesiones de un cliente", "descargó la lista de clientes"]));
  });

  it("keeps prospects from the feria, links them when they sign up and forgets them with the account", async () => {
    const token = await adminToken();
    const bulk = await app.inject({ method: "POST", url: "/admin/leads/bulk", headers: as(token), payload: {
      source: "feria", rows: [{ name: "Don Pedro", phone: "315 444 0099", place: "Neiva" }, { name: "Repetido", phone: "3154440099" }, { name: "Sin celular" }, { name: "Malo", phone: "12" }],
    } });
    expect(bulk.json()).toEqual({ added: 2, skipped: 2 });
    expect((await app.inject({ method: "POST", url: "/admin/leads", headers: as(token), payload: { name: "X", phone: "abc" } })).statusCode).toBe(400);

    const farmer = await login("3154440099");
    const leads = (await app.inject({ method: "GET", url: "/admin/leads?q=pedro", headers: as(token) })).json().rows;
    expect(leads).toHaveLength(1);
    expect(leads[0].clientId).toBe(farmer.user.id);
    await app.inject({ method: "POST", url: `/admin/leads/${leads[0].id}/notes`, headers: as(token), payload: { kind: "llamada", text: "Tiene 80 vacas" } });
    await app.inject({ method: "PATCH", url: `/admin/clients/${farmer.user.id}/crm`, headers: as(token), payload: { stage: "contactado" } });
    await app.inject({ method: "POST", url: `/admin/clients/${farmer.user.id}/notes`, headers: as(token), payload: { kind: "nota", text: "Llamar en enero" } });

    // Erasing the account takes the CRM file and the prospect card with it.
    expect((await app.inject({ method: "DELETE", url: "/me", headers: as(farmer.token) })).statusCode).toBe(200);
    expect((await db.query("SELECT 1 FROM crm")).length).toBe(0);
    expect((await db.query("SELECT 1 FROM crm_notes")).length).toBe(0);
    expect((await db.query("SELECT name FROM leads")).map((r) => (r as { name: string }).name)).toEqual(["Sin celular"]);
  });
});

describe("veterinarios y ofertas desde el panel", () => {
  it("a vet shows to farmers once verified; a rejected one doesn't", async () => {
    const vet = await login("3201112233");
    await app.inject({ method: "POST", url: "/vets", headers: as(vet.token), payload: { name: "Dra. Ana Ruiz", license: "MV-1234", phone: "3201112233", municipality: "Neiva", department: "Huila", services: ["Partos"] } });
    const farmer = await login("3154440099");
    const seen = async () => (await app.inject({ method: "GET", url: "/vets?municipality=Neiva", headers: as(farmer.token) })).json().length;
    expect(await seen()).toBe(0);

    const token = await adminToken();
    const pending = (await app.inject({ method: "GET", url: "/admin/vets", headers: as(token) })).json().rows;
    expect(pending).toHaveLength(1);
    expect((await app.inject({ method: "GET", url: "/admin/stats", headers: as(token) })).json().vetsPending).toBe(1);
    await app.inject({ method: "POST", url: `/admin/vets/${pending[0].id}/review`, headers: as(token), payload: { verified: true } });
    expect(await seen()).toBe(1);
    await app.inject({ method: "POST", url: `/admin/vets/${pending[0].id}/review`, headers: as(token), payload: { verified: false, note: "Tarjeta vencida" } });
    expect(await seen()).toBe(0);
    expect((await app.inject({ method: "GET", url: "/admin/vets?status=rechazados", headers: as(token) })).json().rows[0].reviewNote).toBe("Tarjeta vencida");
  });

  it("publishes offers to the app: new, edited, paused and checked", async () => {
    const today = await app.inject({ method: "GET", url: "/offers" });
    expect(today.statusCode).toBe(200);
    const token = await adminToken();
    const all = (await app.inject({ method: "GET", url: "/admin/offers", headers: as(token) })).json();
    expect(all.map((o: { id: string }) => o.id)).toEqual(DEFAULT_OFFERS.map((o) => o.id));

    const offer = { id: "of-navidad", productId: "rfid", pct: 20, title: "Aretes con 20 % menos", detail: "Solo en diciembre", until: "2099-12-31", where: ["inicio"], action: "Identifica tus terneros", ask: "Pedir aretes", icon: "tag" };
    expect((await app.inject({ method: "POST", url: "/admin/offers", headers: as(token), payload: offer })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/offers" })).json().some((o: { id: string }) => o.id === "of-navidad")).toBe(true);
    await app.inject({ method: "POST", url: "/admin/offers", headers: as(token), payload: { ...offer, active: false } });
    expect((await app.inject({ method: "GET", url: "/offers" })).json().some((o: { id: string }) => o.id === "of-navidad")).toBe(false);

    // Broken offers are refused: unknown product, a % on a quoted item, an icon the app doesn't have.
    for (const bad of [{ ...offer, productId: "nada" }, { ...offer, productId: undefined, quoteId: "sal", pct: 10 }, { ...offer, icon: "cohete" }]) {
      expect((await app.inject({ method: "POST", url: "/admin/offers", headers: as(token), payload: bad })).statusCode).toBe(400);
    }
    // Only the panel can publish.
    const farmer = await login("3154440099");
    expect((await app.inject({ method: "POST", url: "/admin/offers", headers: as(farmer.token), payload: offer })).statusCode).toBe(401);
  });
});
