import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PullResponse, PushResponse, SyncChange } from "@trazagro/shared";
import { buildApp } from "./app";
import { hablameSms, type SmsSender } from "./auth";
import { embeddedDb, migrate, type Db } from "./db";

let db: Db;
let app: FastifyInstance;
const sent: { phone: string; text: string }[] = [];
const sms: SmsSender = { delivers: false, send: async (phone, text) => { sent.push({ phone, text }); } };

beforeEach(async () => {
  sent.length = 0;
  db = await embeddedDb();
  await migrate(db);
  app = await buildApp({ db, sms, jwtSecret: "test-secret" });
});

afterEach(async () => {
  await app.close();
  await db.close();
});

async function login(phone: string) {
  const req = await app.inject({ method: "POST", url: "/auth/otp/request", payload: { phone } });
  const { devCode } = req.json();
  const res = await app.inject({ method: "POST", url: "/auth/otp/verify", payload: { phone, code: devCode } });
  return res.json().token as string;
}

/** Working in a team is a paid feature: gives the account Esencial (owner token or its auth headers). */
async function team(owner: string | { authorization: string }) {
  const token = typeof owner === "string" ? owner : owner.authorization.slice(7);
  const sub = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString()).sub as string;
  await db.query(`INSERT INTO subscriptions (user_id, plan, trial_used) VALUES ($1, 'esencial', true)
    ON CONFLICT (user_id) DO UPDATE SET plan = 'esencial'`, [sub]);
}

const push = (token: string, changes: SyncChange[]) =>
  app.inject({ method: "POST", url: "/sync/push", headers: { authorization: `Bearer ${token}` }, payload: { changes } });
const pull = (token: string, since = 0) =>
  app.inject({ method: "GET", url: `/sync/pull?since=${since}`, headers: { authorization: `Bearer ${token}` } });

const farm = (id: string, updatedAt = "2026-10-30T10:00:00Z"): SyncChange =>
  ({ table: "farms", id, payload: { id, name: "Finca Prueba", municipality: "Neiva", department: "Huila", createdAt: updatedAt, updatedAt } });
const animal = (id: string, farmId: string, name: string, updatedAt: string): SyncChange =>
  ({ table: "animals", id, payload: { id, farmId, name, sex: "hembra", birthDate: "2024-01-01", origin: "nacido", status: "activo", createdAt: "2026-10-01T00:00:00Z", updatedAt } });
const event = (id: string, farmId: string, notes: string): SyncChange =>
  ({ table: "events", id, payload: { id, farmId, animalId: "a1", type: "nota", date: "2026-10-30", notes, createdAt: "2026-10-30T10:00:00Z" } });

describe("login por SMS", () => {
  it("sends a code and exchanges it for a session", async () => {
    const req = await app.inject({ method: "POST", url: "/auth/otp/request", payload: { phone: "315 444 0099" } });
    expect(req.statusCode).toBe(200);
    expect(sent[0]!.phone).toBe("+573154440099");
    expect(sent[0]!.text).toContain(req.json().devCode);
    const res = await app.inject({ method: "POST", url: "/auth/otp/verify", payload: { phone: "3154440099", code: req.json().devCode } });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.phone).toBe("+573154440099");
    expect(res.json().token).toBeTruthy();
  });

  it("rejects a wrong code and a reused code", async () => {
    const { devCode } = (await app.inject({ method: "POST", url: "/auth/otp/request", payload: { phone: "3154440099" } })).json();
    const wrong = devCode === "000000" ? "111111" : "000000";
    expect((await app.inject({ method: "POST", url: "/auth/otp/verify", payload: { phone: "3154440099", code: wrong } })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/auth/otp/verify", payload: { phone: "3154440099", code: devCode } })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/auth/otp/verify", payload: { phone: "3154440099", code: devCode } })).statusCode).toBe(401);
  });

  it("locks the code after five wrong attempts", async () => {
    const { devCode } = (await app.inject({ method: "POST", url: "/auth/otp/request", payload: { phone: "3154440099" } })).json();
    const wrong = devCode === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await app.inject({ method: "POST", url: "/auth/otp/verify", payload: { phone: "3154440099", code: wrong } });
    expect((await app.inject({ method: "POST", url: "/auth/otp/verify", payload: { phone: "3154440099", code: devCode } })).statusCode).toBe(429);
  });

  it("refuses invalid numbers and a second code within a minute", async () => {
    expect((await app.inject({ method: "POST", url: "/auth/otp/request", payload: { phone: "8712345" } })).statusCode).toBe(400);
    await app.inject({ method: "POST", url: "/auth/otp/request", payload: { phone: "3154440099" } });
    expect((await app.inject({ method: "POST", url: "/auth/otp/request", payload: { phone: "3154440099" } })).statusCode).toBe(429);
  });

  it("renews a valid session and refuses a missing or fake one", async () => {
    const token = await login("3154440099");
    const res = await app.inject({ method: "POST", url: "/auth/refresh", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const fresh = res.json().token as string;
    expect((await pull(fresh)).statusCode).toBe(200);
    const exp = (t: string) => JSON.parse(Buffer.from(t.split(".")[1]!, "base64url").toString()).exp - JSON.parse(Buffer.from(t.split(".")[1]!, "base64url").toString()).iat;
    expect(exp(fresh)).toBe(180 * 24 * 3600);
    expect((await app.inject({ method: "POST", url: "/auth/refresh" })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/auth/refresh", headers: { authorization: "Bearer not-a-token" } })).statusCode).toBe(401);
  });

  it("sends the code without accents and answers 502 if the SMS fails, so they can ask again", async () => {
    await app.inject({ method: "POST", url: "/auth/otp/request", payload: { phone: "3154440099" } });
    expect(sent[0]!.text).toMatch(/^Tu codigo de TrazAgro es \d{6}\./);
    expect(sent[0]!.text).not.toMatch(/[áéíóúñ]/i);
    const failing = await buildApp({ db, sms: { delivers: true, send: async () => { throw new Error("caído"); } }, jwtSecret: "test-secret" });
    const res = await failing.inject({ method: "POST", url: "/auth/otp/request", payload: { phone: "3157770000" } });
    expect(res.statusCode).toBe(502);
    expect(res.json().devCode).toBeUndefined();
    expect((await db.query("SELECT 1 FROM otp_codes WHERE phone = $1", ["+573157770000"])).length).toBe(0);
    await failing.close();
  });

  it("Hablame: posts the number with 57, as a priority message, with the key in the header", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      await hablameSms("clave-prueba").send("+573001234567", "Hola");
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe("https://www.hablame.co/api/sms/v5/send");
      expect((init.headers as Record<string, string>)["X-Hablame-Key"]).toBe("clave-prueba");
      expect(JSON.parse(String(init.body))).toEqual({ priority: true, messages: [{ to: "573001234567", text: "Hola" }] });
      fetchMock.mockResolvedValueOnce(new Response("saldo insuficiente", { status: 402 }));
      await expect(hablameSms("clave-prueba").send("+573001234567", "Hola")).rejects.toThrow(/402/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("requires a session for sync", async () => {
    expect((await app.inject({ method: "GET", url: "/sync/pull" })).statusCode).toBe(401);
    expect((await pull("not-a-token")).statusCode).toBe(401);
  });
});

describe("sincronización", () => {
  it("stores a farm with its animals and returns them on pull", async () => {
    const token = await login("3154440099");
    const res = await push(token, [animal("a1", "f1", "Miel", "2026-10-30T10:00:00Z"), farm("f1")]);
    expect(res.json<PushResponse>()).toEqual({ accepted: ["f1", "a1"], rejected: [] });
    const p = (await pull(token)).json<PullResponse>();
    expect(p.changes.map((c) => c.id)).toEqual(["f1", "a1"]);
    expect(p.more).toBe(false);
  });

  it("is idempotent: pushing the same event twice keeps one copy", async () => {
    const token = await login("3154440099");
    await push(token, [farm("f1"), event("e1", "f1", "primera")]);
    const again = await push(token, [event("e1", "f1", "cambiada")]);
    expect(again.json<PushResponse>().accepted).toEqual(["e1"]);
    const events = (await pull(token)).json<PullResponse>().changes.filter((c) => c.table === "events");
    expect(events).toHaveLength(1);
    expect(events[0]!.payload.notes).toBe("primera");
  });

  it("keeps the newest edit of an animal (last write wins)", async () => {
    const token = await login("3154440099");
    await push(token, [farm("f1"), animal("a1", "f1", "Miel", "2026-10-30T10:00:00Z")]);
    await push(token, [animal("a1", "f1", "Miel vieja", "2026-10-30T09:00:00Z")]);
    await push(token, [animal("a1", "f1", "Miel nueva", "2026-10-30T11:00:00Z")]);
    const a = (await pull(token)).json<PullResponse>().changes.find((c) => c.id === "a1");
    expect(a!.payload.name).toBe("Miel nueva");
  });

  it("pulls only what changed since the cursor", async () => {
    const token = await login("3154440099");
    await push(token, [farm("f1")]);
    const first = (await pull(token)).json<PullResponse>();
    await push(token, [event("e2", "f1", "nueva")]);
    const second = (await pull(token, first.cursor)).json<PullResponse>();
    expect(second.changes.map((c) => c.id)).toEqual(["e2"]);
  });

  it("does not let a user write to or read another person's farm", async () => {
    const owner = await login("3154440099");
    const other = await login("3001112233");
    await push(owner, [farm("f1")]);
    const res = (await push(other, [animal("a9", "f1", "Intrusa", "2026-10-30T12:00:00Z"), farm("f1", "2026-10-31T00:00:00Z")])).json<PushResponse>();
    expect(res.accepted).toEqual([]);
    expect(res.rejected.map((r) => r.id).sort()).toEqual(["a9", "f1"]);
    expect((await pull(other)).json<PullResponse>().changes).toEqual([]);
  });

  it("rejects a change whose payload id doesn't match", async () => {
    const token = await login("3154440099");
    const bad: SyncChange = { table: "farms", id: "f1", payload: { id: "otra" } };
    expect((await push(token, [bad])).json<PushResponse>().rejected[0]!.reason).toMatch(/id/);
  });
});

describe("equipo y permisos", () => {
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });

  it("the owner invites a cowhand who then sees the farm but can't touch the money", async () => {
    const owner = await login("3001112233");
    await push(owner, [farm("f1"), animal("a1", "f1", "Lola", "2026-10-30T10:00:00Z")]);
    await team(owner);
    const inv = await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(owner), payload: { phone: "310 555 0000", role: "vaquero" } });
    expect(inv.statusCode).toBe(200);

    const cowhand = await login("3105550000");
    expect((await app.inject({ method: "GET", url: "/me/farms", headers: auth(cowhand) })).json()).toEqual([{ farmId: "f1", role: "vaquero" }]);
    expect((await pull(cowhand)).json().changes.map((c: SyncChange) => c.id)).toEqual(["f1", "a1"]);

    const money: SyncChange = { table: "movements", id: "m1", payload: { id: "m1", farmId: "f1", kind: "gasto", category: "Sal", amount: 1, date: "2026-10-30", description: "", createdAt: "2026-10-30T10:00:00Z" } };
    const res = (await push(cowhand, [event("e1", "f1", "Vacunada"), money])).json() as PushResponse;
    expect(res.accepted).toEqual(["e1"]);
    expect(res.rejected[0]!.reason).toContain("Vaquero");

    // The owner's books never reach the cowhand's phone.
    const ownerMoney: SyncChange = { ...money, id: "m2", payload: { ...money.payload, id: "m2" } };
    expect(((await push(owner, [ownerMoney])).json() as PushResponse).accepted).toEqual(["m2"]);
    const tables = ((await pull(cowhand)).json() as PullResponse).changes.map((c) => c.table);
    expect(tables).not.toContain("movements");
    expect(((await pull(owner)).json() as PullResponse).changes.map((c) => c.id)).toContain("m2");

    const members = (await app.inject({ method: "GET", url: "/farms/f1/members", headers: auth(cowhand) })).json();
    expect(members.map((m: { role: string }) => m.role)).toEqual(["dueno", "vaquero"]);
    expect((await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(cowhand), payload: { phone: "3209990000", role: "vaquero" } })).statusCode).toBe(403);
  });

  it("protects the owner and lets the owner change or remove others", async () => {
    const owner = await login("3001112233");
    await push(owner, [farm("f1")]);
    await team(owner);
    await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(owner), payload: { phone: "3105550000", role: "administrador" } });
    const admin = await login("3105550000");
    const list = (await app.inject({ method: "GET", url: "/farms/f1/members", headers: auth(admin) })).json() as { userId: string; role: string }[];
    const ownerId = list.find((m) => m.role === "dueno")!.userId;
    const adminId = list.find((m) => m.role === "administrador")!.userId;
    expect((await app.inject({ method: "DELETE", url: `/farms/f1/members/${ownerId}`, headers: auth(admin) })).statusCode).toBe(403);
    await team(owner);
    expect((await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(owner), payload: { phone: "3105550000", role: "vaquero" } })).statusCode).toBe(409);
    expect((await app.inject({ method: "PATCH", url: `/farms/f1/members/${adminId}`, headers: auth(owner), payload: { role: "solo_ver" } })).statusCode).toBe(200);
    const readOnly = (await push(admin, [animal("a9", "f1", "X", "2026-10-30T10:00:00Z")])).json() as PushResponse;
    expect(readOnly.rejected).toHaveLength(1);
    expect((await app.inject({ method: "DELETE", url: `/farms/f1/members/${adminId}`, headers: auth(owner) })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/me/farms", headers: auth(admin) })).json()).toEqual([]);
  });

  it("on the Gratis plan the owner works alone: inviting needs a paid plan or the trial", async () => {
    const owner = await login("3001112233");
    await push(owner, [farm("f1")]);
    const refused = await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(owner), payload: { phone: "3105550000", role: "vaquero" } });
    expect(refused.statusCode).toBe(402);
    expect(refused.json().error).toContain("Esencial");
    // The free trial counts as Esencial.
    const id = (await db.query<{ id: string }>("SELECT id FROM users WHERE phone = '+573001112233'"))[0]!.id;
    await db.query("INSERT INTO subscriptions (user_id, plan, trial_plan, trial_until, trial_used) VALUES ($1, 'gratis', 'esencial', '2099-01-01', true)", [id]);
    expect((await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(owner), payload: { phone: "3105550000", role: "vaquero" } })).statusCode).toBe(200);
  });

  it("an administrator can't promote someone to administrator; only the owner can", async () => {
    const owner = await login("3001112233");
    await push(owner, [farm("f1")]);
    await team(owner);
    await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(owner), payload: { phone: "3105550000", role: "administrador" } });
    await team(owner);
    await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(owner), payload: { phone: "3209990000", role: "vaquero" } });
    const admin = await login("3105550000");
    const list = (await app.inject({ method: "GET", url: "/farms/f1/members", headers: auth(admin) })).json() as { userId: string; role: string }[];
    const cowhandId = list.find((m) => m.role === "vaquero")!.userId;
    expect((await app.inject({ method: "PATCH", url: `/farms/f1/members/${cowhandId}`, headers: auth(admin), payload: { role: "administrador" } })).statusCode).toBe(403);
    expect((await app.inject({ method: "PATCH", url: `/farms/f1/members/${cowhandId}`, headers: auth(admin), payload: { role: "solo_ver" } })).statusCode).toBe(200);
    expect((await app.inject({ method: "PATCH", url: `/farms/f1/members/${cowhandId}`, headers: auth(owner), payload: { role: "administrador" } })).statusCode).toBe(200);
  });
});

describe("VetConecta", () => {
  it("answers 503 when the server has no Claude key, and requires a session", async () => {
    expect((await app.inject({ method: "POST", url: "/vet/ask", payload: { messages: [{ role: "user", content: "hola" }] } })).statusCode).toBe(401);
    const token = await login("3001112233");
    const res = await app.inject({ method: "POST", url: "/vet/ask", headers: { authorization: `Bearer ${token}` }, payload: { messages: [{ role: "user", content: "hola" }] } });
    expect(process.env.ANTHROPIC_API_KEY ? [200, 502] : [503]).toContain(res.statusCode);
  });
});

describe("límite de intentos por IP", () => {
  it("blocks a flood of code requests from one connection", async () => {
    const limited = await buildApp({ db, sms, jwtSecret: "test-secret", limits: { otpRequest: { max: 3, windowMs: 60_000 }, otpVerify: { max: 2, windowMs: 60_000 } } });
    const ask = (phone: string) => limited.inject({ method: "POST", url: "/auth/otp/request", payload: { phone } });
    for (const p of ["3001000001", "3001000002", "3001000003"]) expect((await ask(p)).statusCode).toBe(200);
    const blocked = await ask("3001000004");
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers["retry-after"]).toBeDefined();
    const check = () => limited.inject({ method: "POST", url: "/auth/otp/verify", payload: { phone: "3001000001", code: "000000" } });
    expect((await check()).statusCode).toBe(401);
    expect((await check()).statusCode).toBe(401);
    expect((await check()).statusCode).toBe(429);
    await limited.close();
  });
});

describe("sin eco de los propios cambios", () => {
  it("doesn't send a phone back what it pushed, but other phones get it", async () => {
    const token = await login("3001112233");
    const headers = (device: string) => ({ authorization: `Bearer ${token}`, "x-device-id": device });
    const pushed = await app.inject({ method: "POST", url: "/sync/push", headers: headers("phone-aaaa-1111"), payload: { changes: [farm("f1"), animal("a1", "f1", "Lola", "2026-10-30T10:00:00Z")] } });
    expect((pushed.json() as PushResponse).accepted).toEqual(["f1", "a1"]);

    const own = (await app.inject({ method: "GET", url: "/sync/pull?since=0", headers: headers("phone-aaaa-1111") })).json() as PullResponse;
    expect(own.changes).toEqual([]);
    expect(own.cursor).toBeGreaterThan(0); // the cursor still moves past them

    const other = (await app.inject({ method: "GET", url: "/sync/pull?since=0", headers: headers("phone-bbbb-2222") })).json() as PullResponse;
    expect(other.changes.map((c) => c.id)).toEqual(["f1", "a1"]);

    // An edit from the other phone does come back to the first one.
    await app.inject({ method: "POST", url: "/sync/push", headers: headers("phone-bbbb-2222"), payload: { changes: [animal("a1", "f1", "Lola María", "2026-10-31T10:00:00Z")] } });
    const back = (await app.inject({ method: "GET", url: `/sync/pull?since=${own.cursor}`, headers: headers("phone-aaaa-1111") })).json() as PullResponse;
    expect(back.changes.map((c) => c.payload.name)).toEqual(["Lola María"]);
  });
});

describe("ficha por enlace", () => {
  it("a member creates a read-only link that anyone can open; others can't create one", async () => {
    const owner = await login("3154440099");
    await push(owner, [farm("f1"), animal("a1", "f1", "Rosa", "2026-10-30T10:00:00Z"), event("e1", "f1", "Cojea de la pata trasera")]);
    const res = await app.inject({ method: "POST", url: "/share/animal", headers: { authorization: `Bearer ${owner}` }, payload: { farmId: "f1", animalId: "a1" } });
    expect(res.statusCode).toBe(200);
    const path = new URL(res.json().url).pathname;
    const page = await app.inject({ method: "GET", url: path });
    expect(page.statusCode).toBe(200);
    expect(page.headers["content-type"]).toContain("text/html");
    expect(page.body).toContain("Rosa");
    expect(page.body).toContain("Cojea de la pata trasera");
    expect(page.body).toContain("Finca Prueba");
    // The token is a key: not listed by search engines, not sent to other sites.
    expect(page.headers["x-robots-tag"]).toContain("noindex");
    expect(page.headers["referrer-policy"]).toBe("no-referrer");

    const stranger = await login("3001112233");
    const denied = await app.inject({ method: "POST", url: "/share/animal", headers: { authorization: `Bearer ${stranger}` }, payload: { farmId: "f1", animalId: "a1" } });
    expect(denied.statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: "/f/no-existe" })).statusCode).toBe(404);
  });

  it("a link that ran out of time shows the friendly expired page", async () => {
    const owner = await login("3154440099");
    await push(owner, [farm("f1"), animal("a1", "f1", "Miel", "2026-10-30T10:00:00Z")]);
    const { url } = (await app.inject({ method: "POST", url: "/share/animal", headers: { authorization: `Bearer ${owner}` }, payload: { farmId: "f1", animalId: "a1" } })).json();
    await db.query("UPDATE share_links SET expires_at = now() - interval '1 day'");
    const page = await app.inject({ method: "GET", url: new URL(url).pathname });
    expect(page.statusCode).toBe(410);
    expect(page.body).toContain("cumplió su tiempo");
    expect(page.body).toContain("prefers-reduced-motion");
    // A dead link invites to download the app (QR and button); a working ficha doesn't carry that card.
    expect(page.body).toContain("Descargar TrazAgro");
    expect(page.body).toContain("<svg");
    await db.query("UPDATE share_links SET expires_at = now() + interval '1 day'");
    expect((await app.inject({ method: "GET", url: new URL(url).pathname })).body).not.toContain("Descargar TrazAgro");
  });
});

describe("eliminar finca y lote", () => {
  it("only the owner deletes a farm; the team loses it and it can't be uploaded again", async () => {
    const owner = await login("3154440099");
    await team(owner);
    await push(owner, [farm("f1"), animal("a1", "f1", "Miel", "2026-10-30T10:00:00Z")]);
    await app.inject({ method: "POST", url: "/farms/f1/members", headers: { authorization: `Bearer ${owner}` }, payload: { phone: "3001112233", role: "administrador" } });
    const admin = await login("3001112233");
    expect((await app.inject({ method: "DELETE", url: "/farms/f1", headers: { authorization: `Bearer ${admin}` } })).statusCode).toBe(403);

    expect((await app.inject({ method: "DELETE", url: "/farms/f1", headers: { authorization: `Bearer ${owner}` } })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/me/farms", headers: { authorization: `Bearer ${admin}` } })).json()).toEqual([]);
    expect((await app.inject({ method: "GET", url: "/me/farms", headers: { authorization: `Bearer ${owner}` } })).json()).toEqual([]);
    expect((await app.inject({ method: "GET", url: "/me/farms/deleted", headers: { authorization: `Bearer ${owner}` } })).json()).toEqual(["f1"]);
    const [left] = await db.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM records WHERE farm_id = 'f1'");
    expect(left!.n).toBe(0);
    // Another phone of the owner still had it: uploading it again is refused.
    const again: PushResponse = (await push(owner, [farm("f1")])).json();
    expect(again.rejected[0]!.reason).toContain("se eliminó");
  });

  it("a deleted lot reaches the other phones as a tombstone", async () => {
    const owner = await login("3154440099");
    const lot = (deleted?: boolean, updatedAt = "2026-10-30T10:00:00Z"): SyncChange =>
      ({ table: "lots", id: "l1", payload: { id: "l1", farmId: "f1", name: "Lote 2", updatedAt, ...(deleted ? { deleted: true } : {}) } });
    await push(owner, [farm("f1"), lot()]);
    const res: PushResponse = (await push(owner, [lot(true, "2026-11-01T10:00:00Z")])).json();
    expect(res.accepted).toEqual(["l1"]);
    const changes = ((await pull(owner)).json() as PullResponse).changes.filter((c) => c.table === "lots");
    expect(changes).toHaveLength(1);
    expect(changes[0]!.payload.deleted).toBe(true);
  });
});

describe("veterinarios cerca", () => {
  it("a vet registers; farmers see only verified vets, nearest first", async () => {
    const vet = await login("3105556677");
    const reg = await app.inject({ method: "POST", url: "/vets", headers: { authorization: `Bearer ${vet}` },
      payload: { name: "Dra. Ana Pérez", license: "TP-12345", phone: "3105556677", municipality: "Pitalito", department: "Huila", services: ["Reproducción"] } });
    expect(reg.statusCode).toBe(200);
    const farmer = await login("3154440099");
    const get = (token: string) => app.inject({ method: "GET", url: "/vets?municipality=Pitalito&department=Huila", headers: { authorization: `Bearer ${token}` } });
    expect((await get(farmer)).json()).toEqual([]);
    expect((await get(vet)).json()[0].mine).toBe(true);
    await db.query("UPDATE vets SET verified = true");
    const list = (await get(farmer)).json();
    expect(list[0].name).toBe("Dra. Ana Pérez");
    expect(list[0].phone).toBe("+573105556677");
  });
});

describe("conflictos entre celulares", () => {
  it("returns the newer copy when an older, different edit arrives", async () => {
    const token = await login("3154440099");
    await push(token, [farm("f1"), animal("a1", "f1", "Miel nueva", "2026-10-30T11:00:00Z")]);
    const res = (await push(token, [animal("a1", "f1", "Miel vieja", "2026-10-30T09:00:00Z")])).json<PushResponse>();
    expect(res.accepted).toEqual(["a1"]);
    expect(res.conflicts).toHaveLength(1);
    expect(res.conflicts![0]!.server.name).toBe("Miel nueva");
    expect(res.conflicts![0]!.mine.name).toBe("Miel vieja");
    // The same version sent twice is not a conflict.
    expect((await push(token, [animal("a1", "f1", "Miel nueva", "2026-10-30T11:00:00Z")])).json<PushResponse>().conflicts).toBeUndefined();
  });

  it("stores edits of records without a save time (lots, products)", async () => {
    const token = await login("3154440099");
    const product = (stock: number): SyncChange => ({ table: "products", id: "p1", payload: { id: "p1", farmId: "f1", name: "Ivermectina", kind: "medicamento", unit: "ml", stock, withdrawalMilkDays: 0, withdrawalMeatDays: 0 } });
    await push(token, [farm("f1"), product(10)]);
    await push(token, [product(4)]);
    const p = (await pull(token)).json<PullResponse>().changes.find((c) => c.id === "p1");
    expect(p!.payload.stock).toBe(4);
  });
});

describe("fotos en la nube", () => {
  it("uploads a photo and lets the farm download it, but not other people", async () => {
    const token = await login("3154440099");
    await push(token, [farm("f1")]);
    const auth = { authorization: `Bearer ${token}` };
    const up = await app.inject({ method: "POST", url: "/photos", headers: auth, payload: { id: "ph1", farmId: "f1", animalId: "a1", createdAt: "2026-11-01T10:00:00Z", mime: "image/jpeg", base64: "aGVsbG8gZm90bw==" } });
    expect(up.statusCode).toBe(200);
    const list = (await app.inject({ method: "GET", url: "/farms/f1/photos", headers: auth })).json();
    expect(list).toEqual([{ id: "ph1", farmId: "f1", animalId: "a1", createdAt: "2026-11-01T10:00:00Z", mime: "image/jpeg" }]);
    expect((await app.inject({ method: "GET", url: "/photos/ph1", headers: auth })).json().base64).toBe("aGVsbG8gZm90bw==");
    const other = { authorization: `Bearer ${await login("3105550000")}` };
    expect((await app.inject({ method: "GET", url: "/photos/ph1", headers: other })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/photos", headers: other, payload: { id: "ph2", farmId: "f1", createdAt: "x", base64: "aGVsbG8gZm90bw==" } })).statusCode).toBe(403);
  });

  it("keeps receipts of Costos away from a cowhand, like the money itself", async () => {
    const owner = { authorization: `Bearer ${await login("3154440099")}` };
    await push(owner.authorization.slice(7), [farm("f1")]);
    const receipt = { id: "rc1", farmId: "f1", movementId: "m1", createdAt: "2026-11-01T10:00:00Z", mime: "image/jpeg", base64: "cmVjaWJvIGRlIHNhbA==" };
    expect((await app.inject({ method: "POST", url: "/photos", headers: owner, payload: receipt })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/farms/f1/photos", headers: owner })).json()).toEqual([
      { id: "rc1", farmId: "f1", movementId: "m1", createdAt: "2026-11-01T10:00:00Z", mime: "image/jpeg" },
    ]);
    await team(owner);
    await app.inject({ method: "POST", url: "/farms/f1/members", headers: owner, payload: { phone: "3105550000", role: "vaquero" } });
    const cowhand = { authorization: `Bearer ${await login("3105550000")}` };
    expect((await app.inject({ method: "GET", url: "/farms/f1/photos", headers: cowhand })).json()).toEqual([]);
    expect((await app.inject({ method: "GET", url: "/photos/rc1", headers: cowhand })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/photos", headers: cowhand, payload: { ...receipt, id: "rc2" } })).statusCode).toBe(403);
  });
});

describe("pasar un animal a otro usuario", () => {
  it("the buyer accepts it with its history and the seller's animal is sold", async () => {
    const seller = await login("3154440099");
    await push(seller, [farm("f1"), animal("a1", "f1", "Miel", "2026-10-30T10:00:00Z"), event("e1", "f1", "vacuna aftosa")]);
    const sellerAuth = { authorization: `Bearer ${seller}` };
    const offer = await app.inject({ method: "POST", url: "/transfers", headers: sellerAuth, payload: { farmId: "f1", animalId: "a1", toPhone: "310 555 0000", price: 2500000 } });
    expect(offer.statusCode).toBe(200);

    const buyer = await login("3105550000");
    const buyerAuth = { authorization: `Bearer ${buyer}` };
    await push(buyer, [farm("f2")]);
    const incoming = (await app.inject({ method: "GET", url: "/transfers/incoming", headers: buyerAuth })).json();
    expect(incoming).toHaveLength(1);
    expect(incoming[0]).toMatchObject({ fromFarm: "Finca Prueba", events: 1, price: 2500000, animal: { name: "Miel" } });
    // Nobody else can accept it.
    const stranger = { authorization: `Bearer ${await login("3209990000")}` };
    expect((await app.inject({ method: "POST", url: `/transfers/${offer.json().id}/accept`, headers: stranger, payload: { farmId: "f2" } })).statusCode).toBe(403);

    // Two taps at once: only one brings the animal in.
    const [acc, twice] = await Promise.all([1, 2].map(() => app.inject({ method: "POST", url: `/transfers/${offer.json().id}/accept`, headers: buyerAuth, payload: { farmId: "f2" } })));
    expect([acc!.statusCode, twice!.statusCode].sort()).toEqual([200, 409]);
    const mine = (await pull(buyer)).json<PullResponse>().changes;
    const got = mine.find((c) => c.table === "animals");
    expect(got!.payload).toMatchObject({ name: "Miel", farmId: "f2", origin: "comprado", status: "activo" });
    expect(mine.filter((c) => c.table === "events").map((c) => c.payload.notes)).toEqual(expect.arrayContaining(["vacuna aftosa"]));

    const theirs = (await pull(seller)).json<PullResponse>().changes;
    expect(theirs.find((c) => c.id === "a1")!.payload.status).toBe("vendido");
    expect(theirs.some((c) => c.table === "events" && c.payload.type === "baja")).toBe(true);
    // Already accepted: a second time is refused.
    expect((await app.inject({ method: "POST", url: `/transfers/${offer.json().id}/accept`, headers: buyerAuth, payload: { farmId: "f2" } })).statusCode).toBe(409);
  });
});

describe("tope diario de SMS", () => {
  it("caps codes per number per day and for the whole service", async () => {
    const capped = await buildApp({ db, sms, jwtSecret: "test-secret", limits: { otpRequest: { max: 100, windowMs: 60_000 }, otpVerify: { max: 100, windowMs: 60_000 }, smsPerPhonePerDay: 2, smsPerDay: 3 } });
    const ask = (phone: string) => capped.inject({ method: "POST", url: "/auth/otp/request", payload: { phone } });
    expect((await ask("3001000001")).statusCode).toBe(200);
    await db.query("UPDATE otp_codes SET created_at = now() - interval '2 minutes'"); // past the 1-minute wait
    expect((await ask("3001000001")).statusCode).toBe(200);
    await db.query("UPDATE otp_codes SET created_at = now() - interval '2 minutes'");
    const third = await ask("3001000001");
    expect(third.statusCode).toBe(429);
    expect(third.json().error).toContain("muchos códigos hoy");
    expect((await ask("3001000002")).statusCode).toBe(200);
    expect((await ask("3001000003")).statusCode).toBe(503); // service-wide ceiling reached
    await capped.close();
  });
});

describe("pasar animales: quién y cuántas veces", () => {
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });
  const offer = (token: string, toPhone = "3105550000") =>
    app.inject({ method: "POST", url: "/transfers", headers: auth(token), payload: { farmId: "f1", animalId: "a1", toPhone } });

  it("a cowhand can't give the owner's animals away, and one animal has one pending pass", async () => {
    const owner = await login("3154440099");
    await push(owner, [farm("f1"), animal("a1", "f1", "Miel", "2026-10-30T10:00:00Z")]);
    await team(owner);
    await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(owner), payload: { phone: "3001112233", role: "vaquero" } });
    const cowhand = await login("3001112233");
    expect((await offer(cowhand)).statusCode).toBe(403);

    expect((await offer(owner)).statusCode).toBe(200);
    expect((await offer(owner, "3209990000")).statusCode).toBe(409);
  });

  it("an animal sold meanwhile can't be accepted, nor offered again", async () => {
    const owner = await login("3154440099");
    await push(owner, [farm("f1"), animal("a1", "f1", "Miel", "2026-10-30T10:00:00Z")]);
    const id = (await offer(owner)).json().id;
    const sold = animal("a1", "f1", "Miel", "2026-11-01T10:00:00Z");
    await push(owner, [{ ...sold, payload: { ...sold.payload, status: "vendido" } }]);
    const buyer = await login("3105550000");
    await push(buyer, [farm("f2")]);
    expect((await app.inject({ method: "POST", url: `/transfers/${id}/accept`, headers: auth(buyer), payload: { farmId: "f2" } })).statusCode).toBe(409);
    expect((await offer(owner, "3209990000")).statusCode).toBe(409);
  });
});

describe("borrar la cuenta", () => {
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });

  it("erases the owner's farms for everyone, stops the old session and leaves a public page", async () => {
    const owner = await login("3001112233");
    await push(owner, [farm("f1"), animal("a1", "f1", "Lola", "2026-10-30T10:00:00Z")]);
    await app.inject({ method: "POST", url: "/photos", headers: auth(owner), payload: { id: "ph1", farmId: "f1", createdAt: "2026-11-01T10:00:00Z", base64: "aGVsbG8gZm90bw==" } });
    await team(owner);
    await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(owner), payload: { phone: "3105550000", role: "vaquero" } });
    const cowhand = await login("3105550000");

    const del = await app.inject({ method: "DELETE", url: "/me", headers: auth(owner) });
    expect(del.json()).toEqual({ ok: true, farmsDeleted: 1 });
    // The old session no longer works, not even to renew itself.
    expect((await app.inject({ method: "GET", url: "/me/farms", headers: auth(owner) })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/auth/refresh", headers: auth(owner) })).statusCode).toBe(401);
    // The team loses the farm, its animals and photos.
    expect((await app.inject({ method: "GET", url: "/me/farms", headers: auth(cowhand) })).json()).toEqual([]);
    expect((await pull(cowhand)).json().changes).toEqual([]);
    expect(await db.query("SELECT id FROM photos")).toEqual([]);
    // The same number can start over with an empty account.
    const again = await login("3001112233");
    expect((await app.inject({ method: "GET", url: "/me/farms", headers: auth(again) })).json()).toEqual([]);

    const page = await app.inject({ method: "GET", url: "/borrar-cuenta" });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain("Borrar tu cuenta");
  });

  it("a team member erasing their account only leaves the farm", async () => {
    const owner = await login("3001112233");
    await push(owner, [farm("f1"), animal("a1", "f1", "Lola", "2026-10-30T10:00:00Z")]);
    await team(owner);
    await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(owner), payload: { phone: "3105550000", role: "vaquero" } });
    const cowhand = await login("3105550000");
    expect((await app.inject({ method: "DELETE", url: "/me", headers: auth(cowhand) })).json()).toEqual({ ok: true, farmsDeleted: 0 });
    const members = (await app.inject({ method: "GET", url: "/farms/f1/members", headers: auth(owner) })).json();
    expect(members.map((m: { role: string }) => m.role)).toEqual(["dueno"]);
    expect((await pull(owner)).json().changes.map((c: SyncChange) => c.id)).toEqual(["f1", "a1"]);
  });
});

describe("límites del plan en el servidor", () => {
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });
  const herd = (farmId: string, from: number, n: number) =>
    Array.from({ length: n }, (_, i) => animal(`${farmId}-a${from + i}`, farmId, `Vaca ${from + i}`, "2026-10-30T10:00:00Z"));

  it("Gratis: one farm; past 25 animals the trial starts once, and after it ends new animals wait", async () => {
    const owner = await login("3001112233");
    expect(((await push(owner, [farm("f1"), ...herd("f1", 1, 25)])).json() as PushResponse).rejected).toEqual([]);
    const second = (await push(owner, [farm("f2")])).json() as PushResponse;
    expect(second.rejected[0]!.reason).toContain("1 finca");

    // Animal 26: the 30-day Esencial trial starts on the server too.
    expect(((await push(owner, herd("f1", 26, 1))).json() as PushResponse).accepted).toEqual(["f1-a26"]);
    expect((await app.inject({ method: "GET", url: "/me/plan", headers: auth(owner) })).json()).toMatchObject({ plan: "gratis", effective: "esencial", trialUsed: true });

    // Trial over: back to 25, so new active animals are refused, but editing an existing one still works.
    await db.query("UPDATE subscriptions SET trial_until = '2026-01-01'");
    const late = (await push(owner, herd("f1", 27, 1))).json() as PushResponse;
    expect(late.rejected[0]!.reason).toContain("permite 25 animales");
    expect(((await push(owner, [animal("f1-a1", "f1", "Renombrada", "2026-11-30T10:00:00Z")])).json() as PushResponse).accepted).toEqual(["f1-a1"]);
  });

  it("a cowhand's new animals count on the owner's plan; a paid plan has more room", async () => {
    const owner = await login("3001112233");
    const id = (await db.query<{ id: string }>("SELECT id FROM users WHERE phone = '+573001112233'"))[0]!.id;
    await db.query("INSERT INTO subscriptions (user_id, plan, trial_used) VALUES ($1, 'esencial', true)", [id]);
    await push(owner, [farm("f1"), ...herd("f1", 1, 100)]);
    await team(owner);
    await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(owner), payload: { phone: "3105550000", role: "vaquero" } });
    const cowhand = await login("3105550000");
    expect(((await push(cowhand, herd("f1", 101, 1))).json() as PushResponse).rejected[0]!.reason).toContain("Esencial");
  });
});

describe("VetConecta con cupo", () => {
  it("counts answers against the plan's monthly quota and limits questions per minute", async () => {
    const asked: number[] = [];
    const vetApp = await buildApp({ db, sms, jwtSecret: "test-secret", vetAsk: async (m) => { asked.push(m.length); return "Revise la temperatura."; } });
    const token = await (async () => {
      const { devCode } = (await vetApp.inject({ method: "POST", url: "/auth/otp/request", payload: { phone: "3001112233" } })).json();
      return (await vetApp.inject({ method: "POST", url: "/auth/otp/verify", payload: { phone: "3001112233", code: devCode } })).json().token as string;
    })();
    const ask = () => vetApp.inject({ method: "POST", url: "/vet/ask", headers: { authorization: `Bearer ${token}` }, payload: { messages: [{ role: "user", content: "¿Fiebre?" }] } });
    expect((await ask()).json()).toEqual({ answer: "Revise la temperatura." });
    // Gratis has 10 a month: with 9 more already used, the next is refused before calling Claude.
    const id = (await db.query<{ id: string }>("SELECT id FROM users WHERE phone = '+573001112233'"))[0]!.id;
    for (let i = 0; i < 9; i++) await db.query("INSERT INTO vet_questions (user_id) VALUES ($1)", [id]);
    const over = await ask();
    expect(over.statusCode).toBe(429);
    expect(over.json().error).toContain("10 preguntas");
    expect(asked).toHaveLength(1);
    await vetApp.close();
  });
});

describe("cerrar sesión en todos los celulares", () => {
  it("ends every session of the account; a new login works", async () => {
    const phoneA = await login("3001112233");
    const phoneB = (await app.inject({ method: "POST", url: "/auth/refresh", headers: { authorization: `Bearer ${phoneA}` } })).json().token as string;
    expect((await app.inject({ method: "POST", url: "/auth/logout-all", headers: { authorization: `Bearer ${phoneB}` } })).statusCode).toBe(200);
    for (const t of [phoneA, phoneB]) {
      const res = await app.inject({ method: "GET", url: "/me/farms", headers: { authorization: `Bearer ${t}` } });
      expect(res.statusCode).toBe(401);
      expect(res.json().error).toContain("todos los celulares");
    }
    await db.query("DELETE FROM otp_codes");
    const fresh = await login("3001112233");
    expect((await app.inject({ method: "GET", url: "/me/farms", headers: { authorization: `Bearer ${fresh}` } })).statusCode).toBe(200);
  });
});

describe("hallazgos medios", () => {
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });

  it("refuses records with the wrong shape or too big, keeps good ones", async () => {
    const owner = await login("3154440099");
    const bad = animal("a2", "f1", "Mala", "2026-10-30T10:00:00Z");
    const big = event("e9", "f1", "x".repeat(20_000));
    const res = (await push(owner, [
      farm("f1"), animal("a1", "f1", "Miel", "2026-10-30T10:00:00Z"),
      { ...bad, payload: { ...bad.payload, tags: "no es lista" } },
      { table: "milk", id: "m1", payload: { id: "m1", farmId: "f1", date: "2026-10-30", liters: "muchos" } },
      big,
    ])).json() as PushResponse;
    expect(res.accepted).toEqual(["f1", "a1"]);
    const why = Object.fromEntries(res.rejected.map((r) => [r.id, r.reason]));
    expect(Object.keys(why).sort()).toEqual(["a2", "e9", "m1"]);
    expect(why.a2).toContain("tags");
    expect(why.m1).toContain("liters");
    expect(why.e9).toContain("demasiado grande");
  });

  it("only owner or admin create links; they can revoke them all", async () => {
    const owner = await login("3154440099");
    await push(owner, [farm("f1"), animal("a1", "f1", "Miel", "2026-10-30T10:00:00Z")]);
    await team(owner);
    await app.inject({ method: "POST", url: "/farms/f1/members", headers: auth(owner), payload: { phone: "3001112233", role: "vaquero" } });
    const cowhand = await login("3001112233");
    const body = { farmId: "f1", animalId: "a1" };
    expect((await app.inject({ method: "POST", url: "/share/animal", headers: auth(cowhand), payload: body })).statusCode).toBe(403);
    const one = (await app.inject({ method: "POST", url: "/share/animal", headers: auth(owner), payload: body })).json().url as string;
    await app.inject({ method: "POST", url: "/share/animal", headers: auth(owner), payload: body });
    const path = new URL(one).pathname;
    expect((await app.inject({ method: "GET", url: path })).statusCode).toBe(200);
    expect((await app.inject({ method: "DELETE", url: "/share/animal", headers: auth(cowhand), payload: body })).statusCode).toBe(403);
    expect((await app.inject({ method: "DELETE", url: "/share/animal", headers: auth(owner), payload: body })).json()).toEqual({ revoked: 2 });
    expect((await app.inject({ method: "GET", url: path })).statusCode).toBe(404);
  });

  it("caps photos per farm by the owner's plan", async () => {
    const owner = await login("3154440099");
    await push(owner, [farm("f1")]);
    for (let i = 0; i < 150; i++) {
      await db.query("INSERT INTO photos (id, farm_id, created_at, mime, data) VALUES ($1, 'f1', '2026-10-30', 'image/jpeg', 'x')", [`p${i}`]);
    }
    const res = await app.inject({ method: "POST", url: "/photos", headers: auth(owner),
      payload: { id: "nueva", farmId: "f1", createdAt: "2026-10-30T10:00:00Z", base64: "aGVsbG8gd29ybGQ=" } });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toContain("150 fotos");
  });

  it("general limit per IP, CORS only for the allowed pages, tokens hidden in logs", async () => {
    const strict = await buildApp({ db, sms, jwtSecret: "test-secret", limits: { otpRequest: { max: 5, windowMs: 60_000 }, otpVerify: { max: 5, windowMs: 60_000 }, perMinute: 3 }, corsOrigins: ["https://trazagro.co"] });
    for (let i = 0; i < 3; i++) expect((await strict.inject({ method: "GET", url: "/borrar-cuenta" })).statusCode).toBe(200);
    expect((await strict.inject({ method: "GET", url: "/borrar-cuenta" })).statusCode).toBe(429);
    expect((await strict.inject({ method: "GET", url: "/health" })).statusCode).toBe(200);
    const other = await strict.inject({ method: "OPTIONS", url: "/health", headers: { origin: "https://otro.com", "access-control-request-method": "GET" } });
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
    await strict.close();
    const { hideTokens } = await import("./app");
    expect(hideTokens("/f/AbC123xyz?x=1")).toBe("/f/***?x=1");
    expect(hideTokens("/farms/f1")).toBe("/farms/f1");
  });
});
