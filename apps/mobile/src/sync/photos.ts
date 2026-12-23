import { Platform } from "react-native";
import type { SQLiteDatabase } from "expo-sqlite";
import { Directory, File, Paths } from "expo-file-system";
import { api, ApiError } from "../lib/api";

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
    const mime = /\.pdf$/i.test(uri) ? "application/pdf" : /\.png$/i.test(uri) ? "image/png" : "image/jpeg";
    return { mime, base64: await new File(uri).base64() };
  } catch {
    return undefined;
  }
}

/** Saves a downloaded photo (or receipt PDF) where this phone keeps its photos and returns its uri. */
async function storePhoto(id: string, mime: string, base64: string): Promise<string> {
  if (Platform.OS === "web") return `data:${mime};base64,${base64}`;
  const dir = new Directory(Paths.document, "fotos");
  if (!dir.exists) dir.create({ intermediates: true });
  const file = new File(dir, `${id}.${mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : "jpg"}`);
  if (file.exists) file.delete();
  file.create();
  file.write(base64, { encoding: "base64" });
  return file.uri;
}

/** Removes the file of a photo erased for good (web photos are data URLs, nothing to remove). */
export function dropFile(uri: string) {
  if (Platform.OS === "web" || uri.startsWith("data:")) return;
  try { const f = new File(uri); if (f.exists) f.delete(); } catch { /* already gone */ }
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
        movementId: p.movement_id ?? undefined, doc: p.doc ?? undefined, note: p.note ?? undefined, createdAt: p.created_at!,
        deletedAt: p.deleted_at ?? undefined, mime: img.mime, base64: img.base64,
      });
      await db.runAsync("UPDATE photos SET uploaded = 1, deleted_synced = 1 WHERE id = ?", p.id!);
      up += 1;
    } catch {
      break;
    }
  }

  // Papelera: tells the cloud what this phone sent there or brought back, so the other phones follow.
  const moved = await db.getAllAsync<{ id: string; deleted_at: string | null }>(
    "SELECT p.id, p.deleted_at FROM photos p JOIN farms f ON f.id = p.farm_id WHERE f.is_demo = 0 AND p.uploaded = 1 AND p.deleted_synced = 0");
  for (const m of moved) {
    try {
      await api.trashPhoto(token, m.id, !m.deleted_at);
    } catch (e) {
      // Gone from the cloud already (the Papelera was emptied) or not allowed: keep this phone as the cloud says.
      if (!(e instanceof ApiError) || (e.status !== 404 && e.status !== 403)) break;
    }
    await db.runAsync("UPDATE photos SET deleted_synced = 1 WHERE id = ?", m.id);
  }

  const farms = await db.getAllAsync<{ id: string }>("SELECT id FROM farms WHERE is_demo = 0");
  for (const { id: farmId } of farms) {
    let remote;
    try { remote = await api.farmPhotos(token, farmId); } catch { continue; }
    const local = await db.getAllAsync<{ id: string; deleted_at: string | null; deleted_synced: number; uploaded: number; uri: string }>(
      "SELECT id, deleted_at, deleted_synced, uploaded, uri FROM photos WHERE farm_id = ?", farmId);
    const have = new Set(local.map((r) => r.id));
    // What another phone sent to the Papelera (or restored) shows the same here; what was erased for good goes away.
    const byId = new Map(remote.map((m) => [m.id, m]));
    for (const l of local) {
      if (!l.uploaded || !l.deleted_synced) continue;
      const m = byId.get(l.id);
      if (!m) {
        if (l.deleted_at) { await db.runAsync("DELETE FROM photos WHERE id = ?", l.id); dropFile(l.uri); }
        continue;
      }
      if (!!m.deletedAt !== !!l.deleted_at) await db.runAsync("UPDATE photos SET deleted_at = ? WHERE id = ?", m.deletedAt ?? null, l.id);
    }
    const owners = await db.getAllAsync<{ product_id: string | null; movement_id: string | null }>(
      "SELECT product_id, movement_id FROM photos WHERE farm_id = ? AND (product_id IS NOT NULL OR movement_id IS NOT NULL)", farmId);
    const withPhoto = new Set(owners.map((r) => r.product_id ?? r.movement_id!));
    // A product or a movement (receipt) keeps one photo: only the newest one comes down, and only if this phone has none.
    const newestPerOwner = new Map<string, string>();
    for (const m of remote) { const o = m.productId ?? m.movementId; if (o) newestPerOwner.set(o, m.id); }
    const missing = remote.filter((m) => {
      const o = m.productId ?? m.movementId;
      return !have.has(m.id) && !m.deletedAt && (!o || (!withPhoto.has(o) && newestPerOwner.get(o) === m.id));
    });
    for (const m of missing.slice(0, DOWNLOAD_BATCH - down)) {
      try {
        const img = await api.photo(token, m.id);
        const uri = await storePhoto(m.id, img.mime, img.base64);
        await db.runAsync(
          "INSERT OR IGNORE INTO photos (id,farm_id,animal_id,event_id,product_id,movement_id,doc,uri,note,created_at,deleted_at,uploaded) VALUES (?,?,?,?,?,?,?,?,?,?,?,1)",
          m.id, m.farmId, m.animalId ?? null, m.eventId ?? null, m.productId ?? null, m.movementId ?? null, m.doc ?? null, uri, m.note ?? null, m.createdAt,
          m.deletedAt ?? null,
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
