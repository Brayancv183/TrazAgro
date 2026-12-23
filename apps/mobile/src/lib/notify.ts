import { Platform } from "react-native";
import type { SQLiteDatabase } from "expo-sqlite";
import * as Notifications from "expo-notifications";
import { agenda, remindersFor, todayDay, trialReminders } from "@trazagro/shared";
import { getPref, listFarms, loadFarmBundle } from "../db/repo";
import { listNotes } from "./agendaNotes";
import { getPlanState } from "./plan";

/**
 * Phone reminders that need neither internet nor server: the agenda (palpar, partos, fin de retiro, vacunas, vencimientos)
 * is turned into local notifications every time Inicio opens. Web has no local notifications, so there it does nothing.
 */
const CHANNEL = "recordatorios";
let ready = false;

/** Shows reminders even with the app open. Call once when the app starts. */
export function setupNotifications() {
  if (Platform.OS === "web" || ready) return;
  ready = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
  if (Platform.OS === "android") {
    Notifications.setNotificationChannelAsync(CHANNEL, { name: "Recordatorios de la finca", importance: 5 /* AndroidImportance.DEFAULT */ }).catch(() => undefined);
  }
}

/** Local "YYYY-MM-DDTHH:MM" of right now. */
function nowLocal() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Turned off in Ajustes → "Recordatorios en el celular". */
export async function remindersOn(db: SQLiteDatabase) {
  return (await getPref(db, "reminders")) !== "0";
}

/** Replaces the scheduled reminders with the current agenda of every real farm. Returns how many were scheduled. */
export async function refreshReminders(db: SQLiteDatabase, ask = false): Promise<number> {
  if (Platform.OS === "web") return 0;
  if (!(await remindersOn(db))) {
    await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
    return 0;
  }
  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && ask && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return 0;

  const today = todayDay();
  const farms = (await listFarms(db)).filter((f) => !f.isDemo);
  const all: { farm: string; r: ReturnType<typeof remindersFor>[number] }[] = [];
  for (const f of farms) {
    const b = await loadFarmBundle(db, f.id);
    for (const r of remindersFor(agenda(b.animals, b.events, b.products, today, 30), nowLocal())) all.push({ farm: f.name, r });
  }
  // Reminders the person wrote in the Agenda, at the time they chose.
  const now = nowLocal();
  for (const n of await listNotes(db)) {
    const farm = farms.find((f) => f.id === n.farmId);
    const at = `${n.date}T${n.time}`;
    if (farm && at > now) all.push({ farm: farm.name, r: { id: `nota:${n.id}`, at, title: n.title, body: "Recordatorio de tu agenda" } });
  }
  // The end of the free trial: a week, 3 days and 1 day before, and the last day (the account's, not a farm's).
  for (const r of trialReminders((await getPlanState(db)).trial, now)) all.push({ farm: "", r });
  all.sort((a, b) => a.r.at.localeCompare(b.r.at));

  await Notifications.cancelAllScheduledNotificationsAsync();
  const list = all.slice(0, 60);
  for (const { farm, r } of list) {
    const [day, time] = r.at.split("T");
    const [y, m, d] = day!.split("-").map(Number);
    const [hh, mm] = time!.split(":").map(Number);
    await Notifications.scheduleNotificationAsync({
      identifier: `${r.id}@${farm}`,
      content: { title: r.title, body: farm && farms.length > 1 ? `${farm} · ${r.body}` : r.body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(y!, m! - 1, d!, hh!, mm!), channelId: CHANNEL },
    }).catch(() => undefined);
  }
  return list.length;
}
