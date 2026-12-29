import type { SQLiteDatabase } from "expo-sqlite";
import type { Person } from "@trazagro/shared";
import { getPref, setPref } from "../db/core";
import { api } from "./api";

/**
 * «Quién anotó»: every record keeps the account that wrote it (`createdBy`), and this keeps the names so they show
 * without signal. `me` is this phone's account; new records are signed with it (db/core.ts).
 */
const key = (farmId: string) => `people:${farmId}`;

export async function refreshPeople(db: SQLiteDatabase, token: string) {
  const { me, farms } = await api.people(token);
  await setPref(db, "me", me);
  for (const [farmId, list] of Object.entries(farms)) await setPref(db, key(farmId), JSON.stringify(list));
}

export interface Authors {
  /** "Tú", the person's name, or undefined when nobody knows (records from before this was kept, the demo farm). */
  of: (createdBy?: string) => string | undefined;
  /** The same for a document that others will read: the name, never "Tú". */
  name: (createdBy?: string) => string | undefined;
}

export async function loadAuthors(db: SQLiteDatabase, farmId: string): Promise<Authors> {
  let list: Person[] = [];
  try { list = JSON.parse((await getPref(db, key(farmId))) ?? "[]") as Person[]; } catch { /* Without names nothing is shown. */ }
  const names = new Map(list.map((p) => [p.id, p.name]));
  const me = await getPref(db, "me");
  const name = (id?: string) => (id ? names.get(id) : undefined);
  // Working alone, saying who wrote each thing is noise.
  return { of: (id) => (list.length < 2 ? undefined : id && id === me ? "Tú" : name(id)), name };
}
