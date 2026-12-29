import { migrate, postgresDb } from "./db";
import { movePhotos, storeFromEnv } from "./storage";

/** `pnpm fotos:mover`: takes the photos out of the database once the storage is set up. Can be stopped and run again. */
if (!process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL: es la base de la que salen las fotos");
const store = storeFromEnv();
if (!store) throw new Error("Falta configurar el almacenamiento: PHOTOS_S3_ENDPOINT, PHOTOS_S3_BUCKET, PHOTOS_S3_KEY y PHOTOS_S3_SECRET");
const db = postgresDb(process.env.DATABASE_URL);
await migrate(db);
const n = await movePhotos(db, store, (t) => { if (t % 20 === 0) console.log(`${t} fotos…`); });
console.log(n ? `Listo: ${n} fotos pasaron al almacenamiento.` : "No había fotos por mover.");
await db.close();
