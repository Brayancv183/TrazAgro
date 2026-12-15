import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";

/** A photo of an animal (optionally tied to one of its events), backed up in the cloud on sync (sync/photos.ts). */
export interface Photo {
  id: string;
  farmId: string;
  animalId?: string;
  eventId?: string;
  uri: string;
  note?: string;
  createdAt: string;
}

const toPhoto = (r: Record<string, any>): Photo => ({
  id: r.id, farmId: r.farm_id, animalId: r.animal_id ?? undefined, eventId: r.event_id ?? undefined, uri: r.uri, note: r.note ?? undefined, createdAt: r.created_at,
});

export async function listPhotos(db: SQLiteDatabase, farmId: string, animalId?: string): Promise<Photo[]> {
  const rows = animalId
    ? await db.getAllAsync<Record<string, any>>("SELECT * FROM photos WHERE farm_id = ? AND animal_id = ? ORDER BY created_at DESC", farmId, animalId)
    : await db.getAllAsync<Record<string, any>>("SELECT * FROM photos WHERE farm_id = ? AND product_id IS NULL AND movement_id IS NULL ORDER BY created_at DESC", farmId);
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

/** Saves a photo. `createdAt` can be set to file an old picture under the year it was taken. */
export async function addPhoto(db: SQLiteDatabase, p: Omit<Photo, "id" | "createdAt"> & { createdAt?: string }): Promise<Photo> {
  const photo: Photo = { ...p, id: randomUUID(), createdAt: p.createdAt ?? new Date().toISOString() };
  await db.runAsync("INSERT INTO photos (id,farm_id,animal_id,event_id,uri,note,created_at) VALUES (?,?,?,?,?,?,?)",
    photo.id, photo.farmId, photo.animalId ?? null, photo.eventId ?? null, photo.uri, photo.note ?? null, photo.createdAt);
  return photo;
}

export async function deletePhoto(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync("DELETE FROM photos WHERE id = ?", id);
}
