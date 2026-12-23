import { createHash, createHmac } from "node:crypto";
import type { Db } from "./db";

/** Where the bytes of the photos live when they are not in the database. */
export interface PhotoStore {
  put(key: string, bytes: Buffer, mime: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  del(key: string): Promise<void>;
}

export interface S3Config {
  /** "https://<account>.r2.cloudflarestorage.com" or "https://s3.us-east-1.amazonaws.com". */
  endpoint: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
  /** R2 uses "auto". */
  region?: string;
}

const sha = (d: string | Buffer) => createHash("sha256").update(d).digest("hex");
const mac = (k: string | Buffer, d: string) => createHmac("sha256", k).update(d).digest();

/** Headers of a request signed with AWS Signature V4, the one S3, Cloudflare R2 and Backblaze B2 use. */
export function signV4(c: S3Config, method: string, path: string, body: Buffer | undefined, extra: Record<string, string>, now = new Date()): Record<string, string> {
  const region = c.region ?? "auto";
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = stamp.slice(0, 8);
  const hash = sha(body ?? "");
  const headers: Record<string, string> = { ...extra, host: new URL(c.endpoint).host, "x-amz-content-sha256": hash, "x-amz-date": stamp };
  const names = Object.keys(headers).sort();
  const signed = names.join(";");
  const canonical = [method, path, "", ...names.map((n) => `${n}:${headers[n]!.trim()}`), "", signed, hash].join("\n");
  const scope = `${day}/${region}/s3/aws4_request`;
  const key = mac(mac(mac(mac(`AWS4${c.secretKey}`, day), region), "s3"), "aws4_request");
  const signature = createHmac("sha256", key).update(["AWS4-HMAC-SHA256", stamp, scope, sha(canonical)].join("\n")).digest("hex");
  const { host: _host, ...sent } = headers;
  return { ...sent, authorization: `AWS4-HMAC-SHA256 Credential=${c.accessKey}/${scope}, SignedHeaders=${signed}, Signature=${signature}` };
}

/** Any storage that speaks S3 (Cloudflare R2, Amazon S3, Backblaze B2). The bucket must be private. */
export function s3Store(c: S3Config, send: typeof fetch = fetch): PhotoStore {
  const base = c.endpoint.replace(/\/+$/, "");
  async function call(method: string, key: string, body?: Buffer, extra: Record<string, string> = {}) {
    const path = `/${c.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
    const res = await send(`${base}${path}`, { method, headers: signV4(c, method, path, body, extra), body: body && new Uint8Array(body), signal: AbortSignal.timeout(20_000) });
    if (!res.ok && !(method === "DELETE" && res.status === 404)) throw new Error(`Almacenamiento de fotos: ${method} respondió ${res.status}`);
    return res;
  }
  return {
    put: async (key, bytes, mime) => { await call("PUT", key, bytes, { "content-type": mime }); },
    get: async (key) => Buffer.from(await (await call("GET", key)).arrayBuffer()),
    del: async (key) => { await call("DELETE", key); },
  };
}

/** The storage of the environment variables, or undefined: then photos stay in the database, as in development. */
export function storeFromEnv(env: NodeJS.ProcessEnv = process.env): PhotoStore | undefined {
  const { PHOTOS_S3_ENDPOINT: endpoint, PHOTOS_S3_BUCKET: bucket, PHOTOS_S3_KEY: accessKey, PHOTOS_S3_SECRET: secretKey, PHOTOS_S3_REGION: region } = env;
  const given = [endpoint, bucket, accessKey, secretKey].filter(Boolean).length;
  if (!given) return undefined;
  // Half set up is a mistake: better not to start than to fill the database without anyone noticing.
  if (!endpoint || !bucket || !accessKey || !secretKey) throw new Error("Faltan datos del almacenamiento de fotos: PHOTOS_S3_ENDPOINT, PHOTOS_S3_BUCKET, PHOTOS_S3_KEY y PHOTOS_S3_SECRET van juntos");
  if (!endpoint.startsWith("https://")) throw new Error("PHOTOS_S3_ENDPOINT debe empezar con https://");
  return s3Store({ endpoint, bucket, accessKey, secretKey, region });
}

/** Name of the photo's file. The id comes from the phone, so only its hash is used. */
export const photoKey = (farmId: string, id: string) => `fotos/${sha(farmId).slice(0, 24)}/${sha(id)}`;

/** The image in base64, wherever it is. */
export async function photoBase64(store: PhotoStore | undefined, row: { data: string | null; stored: string | null }): Promise<string> {
  if (row.data !== null) return row.data;
  if (!row.stored || !store) throw new Error("La foto está en el almacenamiento y el servidor no tiene sus datos (PHOTOS_S3_…)");
  return (await store.get(row.stored)).toString("base64");
}

/** Erases from the storage the files of photos that were deleted. What fails stays for the next time. */
export async function sweepStorage(db: Db, store: PhotoStore | undefined): Promise<number> {
  if (!store) return 0;
  let n = 0;
  for (const { stored } of await db.query<{ stored: string }>("SELECT stored FROM storage_gone LIMIT 500")) {
    // The same photo uploaded again after being deleted uses the same name: that file is in use.
    const [used] = await db.query("SELECT 1 FROM photos WHERE stored = $1", [stored]);
    try {
      if (!used) await store.del(stored);
    } catch {
      continue;
    }
    await db.query("DELETE FROM storage_gone WHERE stored = $1", [stored]);
    n++;
  }
  return n;
}

/** Moves the photos that are still in the database to the storage, a few at a time. Safe to stop and run again. */
export async function movePhotos(db: Db, store: PhotoStore, onMoved: (total: number) => void = () => undefined): Promise<number> {
  let total = 0;
  for (;;) {
    const rows = await db.query<{ id: string; farm_id: string; mime: string; data: string }>("SELECT id, farm_id, mime, data FROM photos WHERE stored IS NULL AND data IS NOT NULL LIMIT 20");
    if (!rows.length) return total;
    for (const r of rows) {
      const key = photoKey(r.farm_id, r.id);
      await store.put(key, Buffer.from(r.data, "base64"), r.mime);
      // The copy is read back before the one in the database goes away.
      if ((await store.get(key)).toString("base64") !== Buffer.from(r.data, "base64").toString("base64")) throw new Error(`La foto ${r.id} no quedó igual en el almacenamiento; no se borró nada`);
      await db.query("UPDATE photos SET stored = $2, data = NULL WHERE id = $1", [r.id, key]);
      onMoved(++total);
    }
  }
}
