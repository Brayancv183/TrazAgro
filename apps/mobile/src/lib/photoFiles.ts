import { Platform } from "react-native";
import type { SQLiteDatabase } from "expo-sqlite";
import { Directory, File, Paths } from "expo-file-system";
import { randomUUID } from "expo-crypto";

/** The camera and the gallery leave their pictures in the cache, which the phone empties when it runs out of space. */
const isTemporary = (uri: string) => uri.startsWith("file:") && uri.startsWith(Paths.cache.uri);

/** Copies a picture to the app's own folder and returns its new uri; if the copy fails, the one it had. */
export function keepPhoto(uri: string): string {
  if (Platform.OS === "web" || !uri.startsWith("file:")) return uri;
  try {
    const dir = new Directory(Paths.document, "fotos");
    if (!dir.exists) dir.create({ intermediates: true });
    const dest = new File(dir, `${randomUUID()}${/\.png$/i.test(uri) ? ".png" : ".jpg"}`);
    new File(uri).copy(dest);
    return dest.uri;
  } catch {
    return uri;
  }
}

/** Pictures taken before they were copied: brings to the app's folder the ones still in the cache. Safe to run at every start. */
export async function rescuePhotos(db: SQLiteDatabase): Promise<void> {
  if (Platform.OS === "web") return;
  for (const p of await db.getAllAsync<{ id: string; uri: string }>("SELECT id, uri FROM photos WHERE uri LIKE 'file:%'")) {
    if (!isTemporary(p.uri) || !new File(p.uri).exists) continue;
    const uri = keepPhoto(p.uri);
    if (uri !== p.uri) await db.runAsync("UPDATE photos SET uri = ? WHERE id = ?", uri, p.id);
  }
}
