import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import { addDays, newerStamp, todayDay, type FarmNote } from "@trazagro/shared";
import { outbox, type Row } from "../db/core";

/**
 * Reminders written by hand in the Agenda ("Llamar al veterinario", "Comprar sal"), on top of the tasks the agenda
 * works out from the records. They are records of the farm: they reach the person's other phones, and the whole team
 * when they are for everyone (`shared`). Each phone makes its own notification at the chosen time, without internet.
 */
export type AgendaNote = FarmNote;

const toNote = (r: Row): FarmNote => ({
  id: r.id, farmId: r.farm_id, title: r.title, date: r.date, time: r.time, shared: r.shared ? true : undefined,
  createdBy: r.created_by ?? undefined, createdAt: r.created_at, updatedAt: r.updated_at ?? undefined,
});

/** The reminders of one farm, or of every farm on this phone. Those of more than 60 days ago are not shown. */
export async function listNotes(db: SQLiteDatabase, farmId?: string): Promise<AgendaNote[]> {
  const from = addDays(todayDay(), -60);
  const rows = farmId
    ? await db.getAllAsync<Row>("SELECT * FROM notes WHERE farm_id = ? AND deleted = 0 AND date >= ? ORDER BY date, time", farmId, from)
    : await db.getAllAsync<Row>("SELECT * FROM notes WHERE deleted = 0 AND date >= ? ORDER BY date, time", from);
  return rows.map(toNote);
}

export async function addNote(db: SQLiteDatabase, note: Pick<FarmNote, "farmId" | "title" | "date" | "time" | "shared">): Promise<AgendaNote> {
  const n: FarmNote = { ...note, title: note.title.trim().slice(0, 120), shared: note.shared || undefined, id: randomUUID(), createdAt: new Date().toISOString() };
  await db.withTransactionAsync(async () => {
    await db.runAsync("INSERT INTO notes (id,farm_id,title,date,time,shared,created_at) VALUES (?,?,?,?,?,?,?)", n.id, n.farmId, n.title, n.date, n.time, n.shared ? 1 : 0, n.createdAt);
    await outbox(db, n.farmId, "notes", n.id, "insert", n);
  });
  return n;
}

/** Deletes a reminder on every phone that has it. */
export async function removeNote(db: SQLiteDatabase, id: string) {
  const row = await db.getFirstAsync<Row>("SELECT * FROM notes WHERE id = ?", id);
  if (!row) return;
  const n = toNote(row);
  const gone = { ...n, deleted: true, updatedAt: newerStamp(n) };
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE notes SET deleted = 1, updated_at = ? WHERE id = ?", gone.updatedAt, id);
    await outbox(db, n.farmId, "notes", id, "update", gone);
  });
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
