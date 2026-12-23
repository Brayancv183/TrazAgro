import type { SQLiteDatabase } from "expo-sqlite";
import { addDays, agenda, animalLabel, canWrite, milkHeldOn, shortDate, todayDay, withdrawalFor, type AgendaItem, type Animal, type Role } from "@trazagro/shared";
import { deleteMilk, getPref, listFarmsVisible, listMilk, loadFarmBundle, recordMilk, setPref, updateMilk } from "../db/repo";
import { SCHEMA_VERSION } from "../db/schema";
import { doneTasks, setTasksDone, taskKey } from "../lib/agendaDone";
import { listNotes } from "../lib/agendaNotes";

/** What the home-screen widgets show and what their buttons do. No drawing here (see HomeWidgets.tsx). */

export interface WidgetTask {
  /** Same for every render while the task is the same: the tick button sends it back. */
  id: string;
  /** Marks of the agenda items behind the row: more than one when the same job is due for many animals. */
  keys: string[];
  /** Up to 4 letters, on the ear tag. */
  tag: string;
  tone: "lima" | "crema" | "tierra";
  who: string;
  what: string;
  done: boolean;
}

export interface WidgetData {
  farmId: string;
  farm: string;
  /** Place of this farm among the person's, from 1. */
  at: number;
  farms: number;
  /** Pending first, then the ones already ticked. */
  tasks: WidgetTask[];
  left: number;
  /** Animals in days of withdrawal, in one line. */
  alert?: { tag: string; who: string; what: string };
  tomorrow?: string;
  milk: { liters: number; yesterday: number; canWrite: boolean; canTake: boolean; held?: string };
}

/** Why there is nothing to draw: the app has to be opened first. */
export type WidgetState = { ok: true; data: WidgetData } | { ok: false; text: string };

const FARM = "widget_farm";
/** From this many animals with the same job due, they make one row («12 animales · pesar»). */
const GROUP_FROM = 4;

const WHAT: Record<string, { one: string; tone: WidgetTask["tone"] }> = {
  parto: { one: "parto esperado", tone: "lima" }, diag: { one: "palpar", tone: "lima" }, secado: { one: "secar", tone: "lima" },
  vacuna: { one: "revacunar", tone: "tierra" }, peso: { one: "pesar", tone: "crema" }, vence: { one: "vence", tone: "crema" },
};
const kindOf = (i: AgendaItem) => i.id.split(":")[0]!;
const tagOf = (a?: Animal) => (a?.tagVisual ?? a?.name ?? "—").slice(-4).toUpperCase();
const hour = (t: string) => { const [h, m] = t.split(":").map(Number) as [number, number]; return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`; };

async function farmsAndCurrent(db: SQLiteDatabase) {
  const farms = await listFarmsVisible(db);
  const wanted = (await getPref(db, FARM)) ?? (await getPref(db, "current_farm"));
  const at = Math.max(0, farms.findIndex((f) => f.id === wanted));
  return { farms, at, farm: farms[at] };
}

export async function readWidget(db: SQLiteDatabase): Promise<WidgetState> {
  // After an update the tables change the first time the app opens: until then they can't be read safely.
  const version = (await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version"))?.user_version ?? 0;
  if (version !== SCHEMA_VERSION) return { ok: false, text: "Abre TrazAgro una vez para ver tus tareas aquí" };
  const { farms, at, farm } = await farmsAndCurrent(db);
  if (!farm) return { ok: false, text: "Abre TrazAgro y crea tu finca" };

  const today = todayDay();
  const [b, marks, notes, milk, savedRole] = await Promise.all([
    loadFarmBundle(db, farm.id), doneTasks(db), listNotes(db, farm.id), listMilk(db, farm.id, addDays(today, -1)), getPref(db, `role:${farm.id}`),
  ]);
  const byId = new Map(b.animals.map((a) => [a.id, a]));
  const items = agenda(b.animals, b.events, b.products, today, 1).filter((i) => kindOf(i) !== "retiro");
  const nameOf = (i: AgendaItem) => {
    const a = i.animalId ? byId.get(i.animalId) : undefined;
    return a ? animalLabel(a) : b.products.find((p) => p.id === i.productId)?.name ?? i.title;
  };

  const tasks: WidgetTask[] = notes.filter((n) => n.date === today).map((n) => {
    const key = taskKey(farm.id, { id: `nota:${n.id}`, date: n.date });
    return { id: key, keys: [key], tag: "NOTA", tone: "crema", who: n.title, what: hour(n.time), done: !!marks[key] };
  });
  const groups = new Map<string, AgendaItem[]>();
  for (const i of items) if (i.date <= today) groups.set(kindOf(i), [...(groups.get(kindOf(i)) ?? []), i]);
  for (const kind of Object.keys(WHAT)) {
    const list = groups.get(kind) ?? [];
    const { one, tone } = WHAT[kind]!;
    if (list.length >= GROUP_FROM) {
      const keys = list.map((i) => taskKey(farm.id, i));
      const left = keys.filter((k) => !marks[k]).length;
      tasks.push({ id: `${farm.id}|${kind}`, keys, tag: String(left || list.length), tone, who: `${left || list.length} ${kind === "vence" ? "productos" : "animales"}`, what: kind === "vence" ? "vencidos" : one, done: !left });
      continue;
    }
    for (const i of list) {
      const key = taskKey(farm.id, i);
      const late = i.date < today;
      const what = kind === "vence" ? (late ? `venció el ${shortDate(i.date, today)}` : "vence hoy") : late ? `${one}, desde el ${shortDate(i.date, today)}` : one;
      tasks.push({ id: key, keys: [key], tag: kind === "vence" ? "INV" : tagOf(byId.get(i.animalId ?? "")), tone, who: nameOf(i), what, done: !!marks[key] });
    }
  }
  tasks.sort((x, y) => Number(x.done) - Number(y.done));

  const active = b.animals.filter((a) => a.status === "activo");
  const eventsOf = (id: string) => b.events.filter((e) => e.animalId === id);
  const held = active.map((a) => {
    const w = withdrawalFor(eventsOf(a.id), b.products);
    return { a, until: [w.milkUntil, w.meatUntil].filter((d): d is string => !!d && d >= today).sort().pop() };
  }).filter((x): x is { a: Animal; until: string } => !!x.until).sort((x, y) => x.until.localeCompare(y.until));
  const first = held[0];
  const heldMilk = active.find((a) => a.sex === "hembra" && milkHeldOn(eventsOf(a.id), b.products, today));

  const soon = items.find((i) => i.date > today);
  const sum = (day: string) => Math.round(milk.filter((m) => m.date === day).reduce((n, m) => n + m.liters, 0) * 10) / 10;
  const role = (savedRole as Role | undefined) ?? "dueno";
  return {
    ok: true,
    data: {
      farmId: farm.id, farm: farm.name, at: at + 1, farms: farms.length, tasks, left: tasks.filter((t) => !t.done).length,
      alert: first ? {
        tag: tagOf(first.a), who: held.length > 1 ? `${animalLabel(first.a)} y ${held.length - 1} más` : animalLabel(first.a),
        what: held.length > 1 ? "en retiro" : `en retiro hasta el ${shortDate(first.until, today)}`,
      } : undefined,
      tomorrow: soon ? `Mañana: ${soon.title.charAt(0).toLowerCase()}${soon.title.slice(1)}` : undefined,
      milk: {
        liters: sum(today), yesterday: sum(addDays(today, -1)), canWrite: canWrite(role, "milk"),
        canTake: milk.some((m) => m.date === today && !m.animalId && m.session === "dia"), held: heldMilk ? animalLabel(heldMilk) : undefined,
      },
    },
  };
}

/** Does what a widget button says. Unknown actions do nothing. */
export async function runWidgetAction(db: SQLiteDatabase, action: string | undefined, data: Record<string, unknown> = {}): Promise<void> {
  const state = await readWidget(db);
  if (!state.ok) return;
  const now = state.data;
  if (action === "FARM") {
    const { farms, at } = await farmsAndCurrent(db);
    const next = farms[(at + Number(data.step) + farms.length) % farms.length];
    if (next) await setPref(db, FARM, next.id);
  } else if (action === "TASK") {
    // The widget may be showing an old list: only a task that is still there is ticked.
    const task = now.tasks.find((t) => t.id === data.id);
    if (task) await setTasksDone(db, task.keys, !task.done);
  } else if (action === "MILK" && data.farmId === now.farmId && now.milk.canWrite) {
    await addMilk(db, now.farmId, Number(data.step) || 0);
  }
}

/** Adds or takes liters from today's tank total («todo el día»). What was written cow by cow is never touched. */
async function addMilk(db: SQLiteDatabase, farmId: string, step: number) {
  const today = todayDay();
  const tank = (await listMilk(db, farmId, today)).find((m) => m.date === today && !m.animalId && m.session === "dia");
  const liters = Math.max(0, Math.round(((tank?.liters ?? 0) + step) * 10) / 10);
  if (tank) await (liters > 0 ? updateMilk(db, tank, liters) : deleteMilk(db, tank));
  else if (liters > 0) await recordMilk(db, farmId, today, "dia", [{ liters }]);
}
