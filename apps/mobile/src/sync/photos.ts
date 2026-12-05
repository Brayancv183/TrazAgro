import { Platform } from "react-native";
import type { SQLiteDatabase } from "expo-sqlite";
import { Directory, File, Paths } from "expo-file-system";
import { api } from "../lib/api";

/** Photos sent per sync: a phone with little signal uploads a few each time instead of stalling the whole sync. */
const UPLOAD_BATCH = 15;
const DOWNLOAD_BATCH = 25;

async function readBase64(uri: string): Promise<{ mime: string; base64: string } | undefined> {
  const m = /^data:([^;]+);base64,(.*)$/.exec(uri);
  if (m) return { mime: m[1]!, base64: m[2]! };
  try {
    if (Platform.OS === "web") {
      const blob = await (await fetch(uri)).blob();
      const url = await new Promise<string>((ok, fail) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result));
        r.onerror = fail;
        r.readAsDataURL(blob);
      });
      const d = /^data:([^;]+);base64,(.*)$/.exec(url);
      return d ? { mime: d[1]!, base64: d[2]! } : undefined;
    }
    return { mime: /\.png$/i.test(uri) ? "image/png" : "image/jpeg", base64: await new File(uri).base64() };
  } catch {
    return undefined;
  }
}

/** Saves a downloaded photo where this phone keeps its photos and returns its uri. */
async function storePhoto(id: string, mime: string, base64: string): Promise<string> {
  if (Platform.OS === "web") return `data:${mime};base64,${base64}`;
  const dir = new Directory(Paths.document, "fotos");
  if (!dir.exists) dir.create({ intermediates: true });
  const file = new File(dir, `${id}.${mime === "image/png" ? "png" : "jpg"}`);
  if (file.exists) file.delete();
  file.create();
  file.write(base64, { encoding: "base64" });
  return file.uri;
}

/**
 * Backs up this phone's photos in the cloud and brings the ones other phones of the farm took. Runs after the records
 * sync; any failure only leaves the rest for the next time. Demo farms never upload.
 */
export async function syncPhotos(db: SQLiteDatabase, token: string): Promise<{ up: number; down: number }> {
  let up = 0;
  let down = 0;
  const pending = await db.getAllAsync<Record<string, string | null>>(
    `SELECT p.* FROM photos p JOIN farms f ON f.id = p.farm_id WHERE f.is_demo = 0 AND p.uploaded = 0 ORDER BY p.created_at LIMIT ${UPLOAD_BATCH}`,
  );
  for (const p of pending) {
    const img = await readBase64(p.uri!);
    if (!img) continue;
    try {
      await api.uploadPhoto(token, {
        id: p.id!, farmId: p.farm_id!, animalId: p.animal_id ?? undefined, eventId: p.event_id ?? undefined, productId: p.product_id ?? undefined,
        note: p.note ?? undefined, createdAt: p.created_at!, mime: img.mime, base64: img.base64,
      });
      await db.runAsync("UPDATE photos SET uploaded = 1 WHERE id = ?", p.id!);
      up += 1;
    } catch {
      break;
    }
  }

  const farms = await db.getAllAsync<{ id: string }>("SELECT id FROM farms WHERE is_demo = 0");
  for (const { id: farmId } of farms) {
    let remote;
    try { remote = await api.farmPhotos(token, farmId); } catch { continue; }
    const have = new Set((await db.getAllAsync<{ id: string }>("SELECT id FROM photos WHERE farm_id = ?", farmId)).map((r) => r.id));
    const withPhoto = new Set((await db.getAllAsync<{ product_id: string }>("SELECT product_id FROM photos WHERE farm_id = ? AND product_id IS NOT NULL", farmId)).map((r) => r.product_id));
    // A product keeps one photo: only the newest one of each product comes down, and only if this phone has none.
    const newestPerProduct = new Map<string, string>();
    for (const m of remote) if (m.productId) newestPerProduct.set(m.productId, m.id);
    const missing = remote.filter((m) => !have.has(m.id) && (!m.productId || (!withPhoto.has(m.productId) && newestPerProduct.get(m.productId) === m.id)));
    for (const m of missing.slice(0, DOWNLOAD_BATCH - down)) {
      try {
        const img = await api.photo(token, m.id);
        const uri = await storePhoto(m.id, img.mime, img.base64);
        await db.runAsync(
          "INSERT OR IGNORE INTO photos (id,farm_id,animal_id,event_id,product_id,uri,note,created_at,uploaded) VALUES (?,?,?,?,?,?,?,?,1)",
          m.id, m.farmId, m.animalId ?? null, m.eventId ?? null, m.productId ?? null, uri, m.note ?? null, m.createdAt,
        );
        down += 1;
      } catch {
        break;
      }
    }
    if (down >= DOWNLOAD_BATCH) break;
  }
  return { up, down };
}
