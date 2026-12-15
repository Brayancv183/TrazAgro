import { buildApp } from "./app";
import { DEFAULT_LIMITS } from "./rateLimit";
import { consoleSms, hablameSms } from "./auth";
import { embeddedDb, migrate, postgresDb } from "./db";

const production = process.env.NODE_ENV === "production";
const secret = process.env.JWT_SECRET ?? (production ? undefined : "solo-para-desarrollo");
if (!secret) throw new Error("Falta JWT_SECRET");
if (production && !process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL");
// SMS: Hablame when its key is set; without a provider, production would leave people unable to log in.
const sms = process.env.HABLAME_API_KEY ? hablameSms(process.env.HABLAME_API_KEY) : consoleSms;
if (production && !sms.delivers) throw new Error("Falta HABLAME_API_KEY: sin proveedor de SMS nadie podría entrar");

const db = process.env.DATABASE_URL ? postgresDb(process.env.DATABASE_URL) : await embeddedDb(process.env.PGLITE_DIR ?? "./.data");
await migrate(db);

// Development runs many logins from localhost (tests, several tabs): only production uses the strict limits.
const limits = process.env.NODE_ENV === "production" ? DEFAULT_LIMITS
  : { otpRequest: { max: 500, windowMs: 15 * 60_000 }, otpVerify: { max: 1000, windowMs: 15 * 60_000 }, smsPerPhonePerDay: 200, smsPerDay: 100_000 };
const app = await buildApp({ db, sms, jwtSecret: secret, logger: true, limits, trustProxy: process.env.TRUST_PROXY === "1", publicUrl: process.env.PUBLIC_URL });
const port = Number(process.env.PORT ?? 4000);

try {
  await app.listen({ port, host: "0.0.0.0" });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
