import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { buildApp } from "./app";
import { DEFAULT_LIMITS } from "./rateLimit";
import { consoleSms, hablameSms } from "./auth";
import { embeddedDb, migrate, postgresDb } from "./db";
import { storeFromEnv, sweepStorage } from "./storage";

const production = process.env.NODE_ENV === "production";
const secret = process.env.JWT_SECRET ?? (production ? undefined : "solo-para-desarrollo");
if (!secret) throw new Error("Falta JWT_SECRET");
// The secret signs every session: a short one can be guessed offline from a single token.
if (production && secret.length < 32) throw new Error("JWT_SECRET debe tener al menos 32 caracteres (usa: openssl rand -base64 48)");
if (production && !process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL");
// SMS: Hablame when its key is set; without a provider, production would leave people unable to log in.
const sms = process.env.HABLAME_API_KEY ? hablameSms(process.env.HABLAME_API_KEY) : consoleSms;
if (production && !sms.delivers) throw new Error("Falta HABLAME_API_KEY: sin proveedor de SMS nadie podría entrar");

// Development database: outside the project folder, because OneDrive/Dropbox syncing its files while the server
// writes them corrupts it (happened on 17 dic). Only one server at a time may open it.
const devDir = process.env.PGLITE_DIR ?? join(homedir(), ".trazagro", "pglite");
if (!process.env.DATABASE_URL) mkdirSync(devDir, { recursive: true });
const db = process.env.DATABASE_URL ? postgresDb(process.env.DATABASE_URL) : await embeddedDb(devDir);
await migrate(db);

// Development runs many logins from localhost (tests, several tabs): only production uses the strict limits.
const limits = process.env.NODE_ENV === "production" ? DEFAULT_LIMITS
  : { otpRequest: { max: 500, windowMs: 15 * 60_000 }, otpVerify: { max: 1000, windowMs: 15 * 60_000 }, smsPerPhonePerDay: 200, smsPerDay: 100_000, perMinute: 5000 };
// Behind Railway's proxy every request comes from the proxy's IP unless we trust it: then one person hitting a
// limit would block everyone. Railway is detected; elsewhere set TRUST_PROXY=1 when there is a proxy in front.
const trustProxy = process.env.TRUST_PROXY === "1" || (process.env.TRUST_PROXY !== "0" && !!process.env.RAILWAY_ENVIRONMENT);
const corsOrigins = production ? (process.env.CORS_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean) : true;
// Admin panel (apps/admin): only these phones get in, with the SMS code and an authenticator app. Empty = closed.
// In development the test number 300 000 0000 gets in (the SMS code shows on screen, as in the app).
const adminPhones = (process.env.ADMIN_PHONES ?? (production ? "" : "3000000000")).split(",").map((p) => p.trim()).filter(Boolean);
// Each phone can carry its role: "3001112233,3002223344:ventas,3003334455:soporte". Without one, administrador.
const photoStore = storeFromEnv();
const app = await buildApp({ photoStore, db, sms, jwtSecret: secret, logger: true, limits, trustProxy, publicUrl: process.env.PUBLIC_URL, corsOrigins, adminPhones });
if (!adminPhones.length) app.log.info("Panel de administrador cerrado: falta ADMIN_PHONES");
if (production && !trustProxy) app.log.warn("TRUST_PROXY no está activo: si hay un proxy delante, todos compartirán la misma IP en los límites");
if (production && !photoStore) app.log.warn("Las fotos se guardan en la base de datos: configura PHOTOS_S3_… para llevarlas al almacenamiento");
// Files of photos that were deleted (a farm, an account, the Papelera) leave the storage within the hour.
setInterval(() => sweepStorage(db, photoStore).catch((err) => app.log.error({ err }, "No se pudo limpiar el almacenamiento")), 3_600_000).unref();
const port = Number(process.env.PORT ?? 4000);

try {
  await app.listen({ port, host: "0.0.0.0" });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

// A new version or a restart (Railway sends SIGTERM): finish the requests in course and close the database.
let closing = false;
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    setTimeout(() => process.exit(1), 10_000).unref();
    app.close().then(() => db.close()).then(() => process.exit(0), (e) => { app.log.error(e); process.exit(1); });
  });
}
