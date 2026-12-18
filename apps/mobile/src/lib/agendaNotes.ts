import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import { getPref, setPref } from "../db/repo";

/**
 * Personal reminders written in the Agenda ("Llamar al veterinario", "Comprar sal"), on top of the tasks the agenda
 * works out from the records. They live on this phone (prefs) and become a phone notification at the chosen time,
 * without internet. Not shared with the farm's team yet (that needs a synced table).
 */
export interface AgendaNote {
  id: string;
  farmId: string;
  title: string;
  /** "YYYY-MM-DD" */
  date: string;
  /** "HH:MM", local time of the notification. */
  time: string;
}

const KEY = "agenda_notes";

async function readAll(db: SQLiteDatabase): Promise<AgendaNote[]> {
  try {
    const list = JSON.parse((await getPref(db, KEY)) ?? "[]") as AgendaNote[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** The reminders of one farm, or of every farm. */
export async function listNotes(db: SQLiteDatabase, farmId?: string): Promise<AgendaNote[]> {
  const all = await readAll(db);
  return (farmId ? all.filter((n) => n.farmId === farmId) : all).sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
}

export async function addNote(db: SQLiteDatabase, note: Omit<AgendaNote, "id">): Promise<AgendaNote> {
  const n = { ...note, title: note.title.trim().slice(0, 120), id: randomUUID() };
  // Old ones (more than 60 days ago) go away so the list doesn't grow forever.
  const cutoff = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10);
  await setPref(db, KEY, JSON.stringify([...(await readAll(db)).filter((x) => x.date >= cutoff), n]));
  return n;
}

export async function removeNote(db: SQLiteDatabase, id: string) {
  await setPref(db, KEY, JSON.stringify((await readAll(db)).filter((n) => n.id !== id)));
}

/** "HH:MM" from what the person typed ("6", "630", "18:30"); undefined when it isn't a time. */
export function parseTime(text: string): string | undefined {
  const t = text.replace(/[^\d]/g, "");
  if (!t) return undefined;
  const h = Number(t.length <= 2 ? t : t.slice(0, t.length - 2));
  const m = t.length <= 2 ? 0 : Number(t.slice(-2));
  if (h > 23 || m > 59) return undefined;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
