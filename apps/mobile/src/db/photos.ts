import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import type { AnimalDoc } from "@trazagro/shared";

/** A photo of an animal (optionally tied to one of its events), backed up in the cloud on sync (sync/photos.ts). */
export interface Photo {
  id: string;
  farmId: string;
  animalId?: string;
  eventId?: string;
  /** A paper of the animal (certificado de pureza…), a photo or a PDF; not a picture of the animal. */
  doc?: AnimalDoc;
  uri: string;
  note?: string;
  createdAt: string;
  /** In the Papelera since then. */
  deletedAt?: string;
}

const toPhoto = (r: Record<string, any>): Photo => ({
  id: r.id, farmId: r.farm_id, animalId: r.animal_id ?? undefined, eventId: r.event_id ?? undefined, doc: r.doc ?? undefined, uri: r.uri,
  note: r.note ?? undefined, createdAt: r.created_at, deletedAt: r.deleted_at ?? undefined,
});

/** Photos and papers of a farm (or of one animal), without the ones in the Papelera. */
export async function listPhotos(db: SQLiteDatabase, farmId: string, animalId?: string): Promise<Photo[]> {
  const rows = animalId
    ? await db.getAllAsync<Record<string, any>>(
      "SELECT * FROM photos WHERE farm_id = ? AND animal_id = ? AND deleted_at IS NULL ORDER BY created_at DESC", farmId, animalId)
    : await db.getAllAsync<Record<string, any>>(
      "SELECT * FROM photos WHERE farm_id = ? AND product_id IS NULL AND movement_id IS NULL AND deleted_at IS NULL ORDER BY created_at DESC", farmId);
  return rows.map(toPhoto);
}

/** The Papelera of a farm: newest deleted first. */
export async function listTrash(db: SQLiteDatabase, farmId: string): Promise<Photo[]> {
  const rows = await db.getAllAsync<Record<string, any>>(
    "SELECT * FROM photos WHERE farm_id = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC", farmId);
  return rows.map(toPhoto);
}

/** The photo of each inventory product, by product id. */
export async function productPhotos(db: SQLiteDatabase, farmId: string): Promise<Map<string, string>> {
  const rows = await db.getAllAsync<{ product_id: string; uri: string }>(
    "SELECT product_id, uri FROM photos WHERE farm_id = ? AND product_id IS NOT NULL ORDER BY created_at", farmId);
  return new Map(rows.map((r) => [r.product_id, r.uri]));
}

/** Sets (or removes, with no uri) the photo of a product: one per product. */
export async function setProductPhoto(db: SQLiteDatabase, farmId: string, productId: string, uri?: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM photos WHERE product_id = ?", productId);
    if (uri) {
      await db.runAsync("INSERT INTO photos (id,farm_id,product_id,uri,created_at) VALUES (?,?,?,?,?)", randomUUID(), farmId, productId, uri, new Date().toISOString());
    }
  });
}

/** The receipt photo of each Costos movement, by movement id. */
export async function movementPhotos(db: SQLiteDatabase, farmId: string): Promise<Map<string, string>> {
  const rows = await db.getAllAsync<{ movement_id: string; uri: string }>(
    "SELECT movement_id, uri FROM photos WHERE farm_id = ? AND movement_id IS NOT NULL ORDER BY created_at", farmId);
  return new Map(rows.map((r) => [r.movement_id, r.uri]));
}

/** Sets (or removes, with no uri) the receipt of a movement: one per movement, backed up like any photo. */
export async function setMovementPhoto(db: SQLiteDatabase, farmId: string, movementId: string, uri?: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM photos WHERE movement_id = ?", movementId);
    if (uri) {
      await db.runAsync("INSERT INTO photos (id,farm_id,movement_id,uri,note,created_at) VALUES (?,?,?,?,?,?)", randomUUID(), farmId, movementId, uri, "Recibo", new Date().toISOString());
    }
  });
}

/** Saves a photo, or a paper of the animal with `doc`. `createdAt` can be set to file an old picture under its year. */
export async function addPhoto(db: SQLiteDatabase, p: Omit<Photo, "id" | "createdAt" | "deletedAt"> & { createdAt?: string }): Promise<Photo> {
  const photo: Photo = { ...p, id: randomUUID(), createdAt: p.createdAt ?? new Date().toISOString() };
  await db.runAsync("INSERT INTO photos (id,farm_id,animal_id,event_id,doc,uri,note,created_at) VALUES (?,?,?,?,?,?,?,?)",
    photo.id, photo.farmId, photo.animalId ?? null, photo.eventId ?? null, photo.doc ?? null, photo.uri, photo.note ?? null, photo.createdAt);
  return photo;
}

/**
 * Sends a photo to the farm's Papelera: it stops showing here, and on the other phones after their next sync. It can
 * be restored for TRASH_DAYS days; only emptying the Papelera erases it.
 */
export async function deletePhoto(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync("UPDATE photos SET deleted_at = ?, deleted_synced = 0 WHERE id = ?", new Date().toISOString(), id);
}

export async function restorePhoto(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync("UPDATE photos SET deleted_at = NULL, deleted_synced = 0 WHERE id = ?", id);
}

/** Erases the Papelera on this phone (the cloud is emptied first by the caller, when the farm is backed up). */
export async function emptyLocalTrash(db: SQLiteDatabase, farmId: string): Promise<number> {
  const r = await db.runAsync("DELETE FROM photos WHERE farm_id = ? AND deleted_at IS NOT NULL", farmId);
  return r.changes;
}
