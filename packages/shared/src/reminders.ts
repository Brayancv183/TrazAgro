import type { AgendaItem } from "./herd";
import { addDays } from "./rules";

/** A local phone reminder: when (local "YYYY-MM-DDTHH:MM") and what it says. */
export interface Reminder { id: string; at: string; title: string; body: string }

/** Phones limit how many reminders an app can keep scheduled (iOS: 64). */
export const MAX_REMINDERS = 60;

const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/**
 * Turns the agenda into phone reminders that work without internet:
 * - reproduction and revaccination: the evening before («Mañana toca palpar a Miel»);
 * - end of a withdrawal and weighing: that same morning («Hoy termina el retiro de Canela»);
 * - a product that expires: a week before («Esta semana vence Brucelosis RB51»).
 * Only reminders still in the future (after `nowLocal`) are kept, soonest first.
 */
export function remindersFor(items: AgendaItem[], nowLocal: string): Reminder[] {
  const out: Reminder[] = [];
  for (const it of items) {
    let at: string, title: string;
    if (it.kind === "reproduccion") {
      at = `${addDays(it.date, -1)}T18:00`;
      title = it.title.startsWith("Parto esperado") ? `Mañana es el ${lower(it.title)}` : `Mañana toca ${lower(it.title)}`;
    } else if (it.kind === "inventario") {
      at = `${addDays(it.date, -7)}T07:00`;
      title = `Esta semana ${lower(it.title)}`;
    } else if (it.id.startsWith("vacuna:")) {
      at = `${addDays(it.date, -1)}T18:00`;
      title = `Mañana toca ${lower(it.title)}`;
    } else {
      at = `${it.date}T06:30`;
      title = it.title.startsWith("Termina") ? `Hoy ${lower(it.title)}` : `Hoy toca ${lower(it.title)}`;
    }
    if (at > nowLocal) out.push({ id: it.id, at, title, body: it.detail });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at)).slice(0, MAX_REMINDERS);
}
