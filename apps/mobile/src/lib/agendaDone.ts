import type { SQLiteDatabase } from "expo-sqlite";
import { addDays, todayDay } from "@trazagro/shared";
import { getPref, setPref } from "../db/core";

/**
 * Agenda tasks ticked as done from the home-screen widget. A tick only means «ya lo hice»: it doesn't write the vaccine
 * or the weighing, which need the product, the dose or the kilos. When that record is saved the task leaves the agenda by
 * itself. Kept on this phone, by farm, task and due day, so the same task ticked today comes back when it is due again.
 */
const KEY = "agenda_done";
const KEEP_DAYS = 60;

export const taskKey = (farmId: string, item: { id: string; date: string }) => `${farmId}|${item.id}|${item.date}`;

export async function doneTasks(db: SQLiteDatabase): Promise<Record<string, string>> {
  try {
    const map = JSON.parse((await getPref(db, KEY)) ?? "{}");
    return map && typeof map === "object" && !Array.isArray(map) ? map : {};
  } catch {
    return {};
  }
}

/** Ticks or unticks several tasks at once (a widget row can stand for many animals). */
export async function setTasksDone(db: SQLiteDatabase, keys: string[], done: boolean): Promise<void> {
  const today = todayDay();
  const cutoff = addDays(today, -KEEP_DAYS);
  const map = Object.fromEntries(Object.entries(await doneTasks(db)).filter(([, day]) => day >= cutoff));
  for (const k of keys) {
    if (done) map[k] = today;
    else delete map[k];
  }
  await setPref(db, KEY, JSON.stringify(map));
}
