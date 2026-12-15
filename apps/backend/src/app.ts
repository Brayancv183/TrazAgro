import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import { authRoutes, type SmsSender } from "./auth";
import type { Db } from "./db";
import type { RateLimits } from "./rateLimit";
import { memberRoutes } from "./members";
import { vetRoutes, type VetAsk } from "./vet";
import { shareRoutes } from "./share";
import { vetDirectoryRoutes } from "./vets";
import { photoRoutes } from "./photos";
import { transferRoutes } from "./transfers";
import { syncRoutes } from "./sync";
import { accountRoutes } from "./account";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    /** v: the account's token_version when the session was made; raising it ends the session. */
    payload: { sub: string; phone: string; v?: number };
    user: { sub: string; phone: string; v?: number };
  }
}

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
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
  /** VetConecta answerer (tests pass a fake one); by default Claude when ANTHROPIC_API_KEY is set. */
  vetAsk?: VetAsk;
}

export async function buildApp({ db, sms, jwtSecret, logger = false, limits, trustProxy = false, publicUrl, vetAsk }: AppOptions) {
  const app = Fastify({ logger, bodyLimit: 6 * 1024 * 1024, trustProxy });
  await app.register(cors, { origin: true, methods: ["GET", "POST", "PATCH", "DELETE"] });
  await app.register(jwt, { secret: jwtSecret });
  app.decorate("authenticate", async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      await req.jwtVerify();
    } catch {
      return reply.code(401).send({ error: "Inicia sesión de nuevo" });
    }
    // A session of an account that was erased stops working right away.
    const [user] = await db.query<{ token_version: number }>("SELECT token_version FROM users WHERE id = $1", [req.user.sub]);
    if (!user) return reply.code(401).send({ error: "Esta cuenta ya no existe. Entra de nuevo con tu número." });
    if ((req.user.v ?? 0) !== user.token_version) return reply.code(401).send({ error: "Se cerró la sesión en todos los celulares. Entra de nuevo con tu número." });
  });

  app.get("/health", async () => ({ status: "ok", service: "trazagro-backend" }));
  authRoutes(app, db, sms, jwtSecret, limits);
  syncRoutes(app, db);
  memberRoutes(app, db);
  shareRoutes(app, db, publicUrl);
  vetDirectoryRoutes(app, db);
  photoRoutes(app, db);
  transferRoutes(app, db);
  vetRoutes(app, db, vetAsk);
  accountRoutes(app, db);
  return app;
}
