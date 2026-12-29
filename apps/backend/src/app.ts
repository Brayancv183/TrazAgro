import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import { authRoutes, type SmsSender } from "./auth";
import type { Db } from "./db";
import { fixedWindow, type RateLimits } from "./rateLimit";
import { memberRoutes } from "./members";
import { orderRoutes } from "./orders";
import type { PhotoStore } from "./storage";
import { vetRoutes, type VetAsk } from "./vet";
import { shareRoutes } from "./share";
import { vetDirectoryRoutes } from "./vets";
import { photoRoutes } from "./photos";
import { transferRoutes } from "./transfers";
import { syncRoutes } from "./sync";
import { accountRoutes } from "./account";
import { offerRoutes } from "./offers";
import { adminRoutes } from "./admin";
import { referralRoutes } from "./referrals";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    /** v: the account's token_version when the session was made; raising it ends the session. */
    /** scope: only admin panel sessions have one (admin.ts); app routes refuse them, and admin routes need it. */
    payload: { sub: string; phone: string; v?: number; scope?: "admin" | "admin-pending" };
    user: { sub: string; phone: string; v?: number; scope?: "admin" | "admin-pending" };
  }
}

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** Admin panel session (admin.ts). */
    admin: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export interface AppOptions {
  db: Db;
  sms: SmsSender;
  jwtSecret: string;
  logger?: boolean;
  /** Login rate limits per IP (defaults in rateLimit.ts). */
  limits?: RateLimits;
  /** Behind a proxy (Railway, Nginx) set true so req.ip is the client's, not the proxy's. */
  trustProxy?: boolean;
  /** Public address used in shared links (e.g. https://api.trazagro.co). Defaults to the request's host. */
  publicUrl?: string;
  /**
   * Web pages allowed to call the API from a browser. The phone app doesn't need CORS; true = any (development).
   * In production only the addresses in CORS_ORIGINS (e.g. the landing page), or none.
   */
  corsOrigins?: string[] | true;
  /** VetConecta answerer (tests pass a fake one); by default Claude when ANTHROPIC_API_KEY is set. */
  vetAsk?: VetAsk;
  /** Phones allowed in the admin panel (ADMIN_PHONES), each with its role: "3001112233:ventas". Empty = the panel is closed. */
  adminPhones?: string[];
  /** Where photos are kept (storage.ts). Without it, in the database. */
  photoStore?: PhotoStore;
}

/** "/f/AbC123" → "/f/***": the token of a shared link is a key to the ficha. */
export const hideTokens = (url: string) => url.replace(/^\/f\/[^/?#]+/, "/f/***");

export async function buildApp({ db, sms, jwtSecret, logger = false, limits, trustProxy = false, publicUrl, vetAsk, corsOrigins = true, adminPhones = [], photoStore }: AppOptions) {
  const app = Fastify({
    // Shared-link tokens travel in the address: they never go to the logs (whoever reads them could open the ficha).
    logger: logger && { serializers: { req: (req: { method: string; url: string; ip: string }) => ({ method: req.method, url: hideTokens(req.url), remoteAddress: req.ip }) } },
    bodyLimit: 6 * 1024 * 1024, trustProxy,
  });
  await app.register(cors, { origin: corsOrigins === true ? true : corsOrigins.length ? corsOrigins : false, methods: ["GET", "POST", "PATCH", "DELETE"] });
  await app.register(jwt, { secret: jwtSecret });
  app.decorate("authenticate", async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      await req.jwtVerify();
    } catch {
      return reply.code(401).send({ error: "Inicia sesión de nuevo" });
    }
    // An admin panel session is not an account of the app.
    if (req.user.scope) return reply.code(401).send({ error: "Inicia sesión de nuevo" });
    // A session of an account that was erased stops working right away.
    const [user] = await db.query<{ token_version: number; stale: boolean }>(
      "SELECT token_version, (last_seen_at IS NULL OR last_seen_at < now() - interval '1 hour') AS stale FROM users WHERE id = $1", [req.user.sub]);
    if (!user) return reply.code(401).send({ error: "Esta cuenta ya no existe. Entra de nuevo con tu número." });
    if ((req.user.v ?? 0) !== user.token_version) return reply.code(401).send({ error: "Se cerró la sesión en todos los celulares. Entra de nuevo con tu número." });
    // "Activo" in the admin panel: written at most once an hour per account.
    if (user.stale) await db.query("UPDATE users SET last_seen_at = now() WHERE id = $1", [req.user.sub]);
  });

  // General ceiling per IP for every route (login has its own stricter limits): stops a script from hammering
  // the server or filling the database. A phone syncing a big farm uses a few dozen requests a minute.
  const general = fixedWindow(limits?.perMinute ?? 300, 60_000);
  app.addHook("onRequest", async (req, reply) => {
    if (req.url === "/health") return;
    const wait = general.hit(req.ip);
    if (wait) return reply.code(429).header("retry-after", String(wait)).send({ error: "Demasiadas peticiones. Espera un momento." });
  });

  app.get("/health", async () => ({ status: "ok", service: "trazagro-backend" }));
  authRoutes(app, db, sms, jwtSecret, limits);
  syncRoutes(app, db);
  memberRoutes(app, db, jwtSecret);
  orderRoutes(app, db);
  shareRoutes(app, db, publicUrl, photoStore);
  vetDirectoryRoutes(app, db);
  photoRoutes(app, db, photoStore);
  transferRoutes(app, db);
  vetRoutes(app, db, vetAsk);
  accountRoutes(app, db);
  offerRoutes(app, db);
  referralRoutes(app, db, jwtSecret);
  adminRoutes(app, db, jwtSecret, adminPhones);
  return app;
}
