import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { agenda, canManageTeam, colors, shadow, shortDate, todayDay, type AgendaItem, radius } from "@trazagro/shared";
import { loadFarmBundle } from "../db/repo";
import { useFarm, useFarmId } from "../lib/farm";
import { useDbQuery } from "../lib/useDb";
import { Button, Chip, Empty, Field, GreenHeader, Sheet, Txt } from "../ui/kit";
import { DateField, splitDay, toDay } from "../ui/DateField";
import { addNote, listNotes, parseTime, removeNote, type AgendaNote } from "../lib/agendaNotes";
import { doneTasks, setTasksDone, taskKey } from "../lib/agendaDone";
import { refreshReminders } from "../lib/notify";
import { loadAuthors } from "../lib/people";
import { getPref } from "../db/core";
import { Rise, Tap } from "../ui/motion";
import { HeaderAction, SectionLabel } from "../ui/campo/parts";

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
/** Colour bar per kind (Agenda.dc): vaccines amber, weighing blue, reproduction pink, inventory brown, end of withdrawal green. */
const BAR: Record<AgendaItem["kind"], string> = { salud: colors.hoja, pesaje: colors.info, reproduccion: colors.rosa, inventario: colors.tierra };
const barOf = (i: AgendaItem) => (i.id.startsWith("retiro") ? colors.link : BAR[i.kind]);
const HORIZON = 400;
/** Colour of the reminders the person writes, apart from the computed tasks. */
const NOTE_BAR = colors.textMuted;
const TIMES = [{ t: "06:00", label: "6 a. m." }, { t: "12:00", label: "12 m." }, { t: "18:00", label: "6 p. m." }];
/** "18:30" → "6:30 p. m." */
const timeLabel = (t: string) => {
  const [h, m] = t.split(":").map(Number) as [number, number];
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
};

/** What the item's "Hacer" leads to: the record form, the reproduction module, the animal or the inventory. */
function actionOf(i: AgendaItem): Href {
  const [kind] = i.id.split(":");
  if (i.animalId && kind === "vacuna") return { pathname: "/evento/nuevo", params: { kind: "vacuna", animalId: i.animalId } };
  if (i.animalId && kind === "peso") return { pathname: "/evento/nuevo", params: { kind: "pesaje", animalId: i.animalId } };
  if (i.kind === "reproduccion") return "/reproduccion";
  if (i.productId) return "/inventario";
  return { pathname: "/animal/[id]", params: { id: i.animalId! } };
}

/** Agenda sanitaria (Agenda.dc): month calendar with a dot per day that has work, and the chosen day's list. */
export default function AgendaScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const farmId = useFarmId();
  const { can, farms, farm, role, selectFarm } = useFarm();
  const canEdit = can("events");
  // The widget opens the agenda of the farm it is showing.
  const { farmId: asked } = useLocalSearchParams<{ farmId?: string }>();
  const change = asked && farms.some((f) => f.id === asked) ? asked : undefined;
  useEffect(() => { if (change) { selectFarm(change); router.setParams({ farmId: undefined }); } }, [change, selectFarm, router]);
  const today = todayDay();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [sel, setSel] = useState(today);
  const { data } = useDbQuery((d) => loadFarmBundle(d, farmId), [farmId]);
  const { data: notes, reload: reloadNotes } = useDbQuery((d) => listNotes(d, farmId), [farmId]);
  const { data: team } = useDbQuery(async (d) => ({ authors: await loadAuthors(d, farmId), me: await getPref(d, "me") }), [farmId]);
  const { data: marks, reload: reloadMarks } = useDbQuery((d) => doneTasks(d), []);
  const isDone = (i: { id: string; date: string }) => !!marks?.[taskKey(farmId, i)];
  const untick = async (i: { id: string; date: string }) => { await setTasksDone(db, [taskKey(farmId, i)], false); reloadMarks(); };
  const [writing, setWriting] = useState(false);
  const noteDays = new Set((notes ?? []).map((n) => n.date));
  const items = data ? agenda(data.animals, data.events, data.products, today, HORIZON) : [];
  const byDay = new Map<string, AgendaItem[]>();
  for (const i of items) byDay.set(i.date, [...(byDay.get(i.date) ?? []), i]);
  const overdue = items.filter((i) => i.date < today).sort((x, y) => Number(isDone(x)) - Number(isDone(y)));
  const late = overdue.filter((i) => !isDone(i)).length;
  const dayItems = byDay.get(sel) ?? [];
  const dayNotes = (notes ?? []).filter((n) => n.date === sel);
  const next = items.filter((i) => i.date > today).slice(0, 1)[0];

  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  const shift = (d: number) => {
    const t = new Date(Date.UTC(y, m - 1 + d, 1)).toISOString().slice(0, 7);
    setMonth(t);
  };

  function open(i: AgendaItem) {
    if (i.animalId) router.push({ pathname: "/animal/[id]", params: { id: i.animalId } });
    else if (i.productId) router.push("/inventario");
  }

  const dayTitle = `${sel === today ? "Hoy, " : ""}${Number(sel.slice(8))} de ${MONTHS[Number(sel.slice(5, 7)) - 1]!.toLowerCase()}`;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
      <Sheet open={writing} onClose={() => setWriting(false)} title="Recordarme algo">
        {writing ? <NoteForm day={sel} today={today} canShare={canEdit && !farm?.isDemo} onSave={async (n) => {
          await addNote(db, { ...n, farmId });
          setWriting(false);
          setSel(n.date);
          setMonth(n.date.slice(0, 7));
          reloadNotes();
          await refreshReminders(db, true).catch(() => undefined);
        }} /> : null}
      </Sheet>
      <GreenHeader back title="Agenda sanitaria" waveHeight={40}
        right={canEdit ? <HeaderAction label="Registrar" accessibilityLabel="Registrar vacuna, pesaje o tratamiento" onPress={() => router.push("/evento/nuevo")} /> : undefined} />

      <View style={s.main}>
        <Rise index={0} style={s.calendar}>
          <View style={s.calHead}>
            <Tap accessibilityRole="button" accessibilityLabel="Mes anterior" onPress={() => shift(-1)} style={s.nav}><Txt w="extrabold" size={16}>‹</Txt></Tap>
            <Txt w="extrabold" size={16}>{`${MONTHS[m - 1]} ${y}`}</Txt>
            <Tap accessibilityRole="button" accessibilityLabel="Mes siguiente" onPress={() => shift(1)} style={s.nav}><Txt w="extrabold" size={16}>›</Txt></Tap>
          </View>
          <View style={s.week}>
            {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => <Txt key={i} w="extrabold" size={11} color={colors.textMuted} style={s.weekDay}>{d}</Txt>)}
          </View>
          <View style={s.cells}>
            {cells.map((c, i) => {
              if (!c) return <View key={`b${i}`} style={s.cell} />;
              const ev = byDay.get(c);
              const mine = noteDays.has(c);
              const on = c === sel, isToday = c === today;
              return (
                <View key={c} style={s.cell}>
                  <Tap accessibilityRole="button" accessibilityLabel={`${Number(c.slice(8))} de ${MONTHS[m - 1]!.toLowerCase()}${ev ? `, ${ev.length} ${ev.length === 1 ? "tarea" : "tareas"}` : ""}`}
                    accessibilityState={{ selected: on }} onPress={() => setSel(c)}
                    style={[s.day, on ? { backgroundColor: colors.selva } : isToday ? { backgroundColor: colors.greenSoft } : null]}>
                    <Txt w={on || isToday ? "extrabold" : "semibold"} size={14} color={on ? colors.onDark : isToday ? colors.selva : colors.text}>{Number(c.slice(8))}</Txt>
                    <View style={[s.dot, ev ? { backgroundColor: on ? colors.onDark : c < today ? colors.urgent : barOf(ev[0]!) } : mine ? { backgroundColor: on ? colors.onDark : NOTE_BAR } : null]} />
                  </Tap>
                </View>
              );
            })}
          </View>
        </Rise>

        <Rise index={1} style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <Txt w="extrabold" size={17} style={{ flex: 1 }}>{dayTitle}</Txt>
            <Tap accessibilityRole="button" accessibilityLabel="Recordarme algo este día" onPress={() => setWriting(true)} style={s.addNote}>
              <Txt w="extrabold" size={13} color={colors.onDark}>+ Recordarme algo</Txt>
            </Tap>
          </View>
          {dayNotes.map((n) => <NoteRow key={n.id} note={n} by={n.shared ? team?.authors.of(n.createdBy) : undefined} mine={!n.shared || canManageTeam(role) || !n.createdBy || n.createdBy === team?.me} done={isDone({ id: `nota:${n.id}`, date: n.date })} onUntick={() => untick({ id: `nota:${n.id}`, date: n.date })} onRemove={async () => { await removeNote(db, n.id); reloadNotes(); await refreshReminders(db).catch(() => undefined); }} />)}
          {dayItems.length ? dayItems.map((i) => <Task key={i.id} item={i} today={today} done={isDone(i)} onUntick={() => untick(i)} onOpen={() => open(i)} onDo={canEdit ? () => router.push(actionOf(i)) : undefined} />) : dayNotes.length ? null : (
            <View style={s.none}>
              <Txt size={14} color={colors.textMuted} style={{ textAlign: "center" }}>
                {data ? (next && sel === today ? `Nada programado hoy. Lo próximo: ${next.title.charAt(0).toLowerCase()}${next.title.slice(1)}, el ${shortDate(next.date, today)}.` : "Nada programado este día.") : "Cargando…"}
              </Txt>
            </View>
          )}
        </Rise>

        {overdue.length ? (
          <Rise index={2} style={{ gap: 10 }}>
            <SectionLabel color={colors.danger}>{late ? `Atrasado · ${late}` : "Atrasado"}</SectionLabel>
            {overdue.map((i) => <Task key={i.id} item={i} today={today} late done={isDone(i)} onUntick={() => untick(i)} onOpen={() => open(i)} onDo={canEdit ? () => router.push(actionOf(i)) : undefined} />)}
          </Rise>
        ) : null}
        {data && !items.length ? <Empty title="Nada pendiente" text="Cuando registres servicios, vacunas y pesajes, aquí verás lo que toca." /> : null}
        <Txt size={12} color={colors.textMuted} style={{ textAlign: "center" }}>{`Calculada de tus registros: vacunas cada 6 meses, pesajes cada 60 días, palpación, secado y parto. Te avisa en el celular aunque no haya internet. Lo que anotes en «Recordarme algo» te llega a la hora que elijas (solo en este celular).`}</Txt>
      </View>
    </ScrollView>
  );
}

/** What was ticked in the widget: said apart, because the tick doesn't write the vaccine or the weighing. */
function DoneLine({ text, onUntick }: { text: string; onUntick: () => void }) {
  return (
    <Tap accessibilityRole="button" accessibilityLabel={`${text}. Toca para desmarcar`} onPress={onUntick} hitSlop={6}>
      <Txt w="semibold" size={12} color={colors.selva}>{text}</Txt>
    </Tap>
  );
}

function NoteRow({ note, by, mine, done, onUntick, onRemove }: { note: AgendaNote; by?: string; mine: boolean; done: boolean; onUntick: () => void; onRemove: () => void }) {
  return (
    <View style={s.task}>
      <View style={[s.taskMain, { flex: 1 }]}>
        <View style={[s.bar, { backgroundColor: NOTE_BAR }]} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt w="extrabold" size={15}>{note.title}</Txt>
          <Txt size={13} color={colors.textMuted}>{`${note.shared ? "Para todo el equipo" : "Te aviso"} a las ${timeLabel(note.time)}${by ? ` · ${by === "Tú" ? "lo anotaste tú" : `anotó ${by}`}` : ""}`}</Txt>
          {done ? <DoneLine text="✓ Hecho · desmarcar" onUntick={onUntick} /> : null}
        </View>
      </View>
      {mine ? (
        <Tap accessibilityRole="button" accessibilityLabel={`Quitar recordatorio: ${note.title}`} onPress={onRemove} hitSlop={6} style={s.doBtn}>
          <Txt w="extrabold" size={12} color={colors.danger}>Quitar</Txt>
        </Tap>
      ) : null}
    </View>
  );
}

/** What to remember, the day (the one chosen in the calendar) and the time of the notification. */
function NoteForm({ day, today, canShare, onSave }: { day: string; today: string; canShare: boolean; onSave: (n: { title: string; date: string; time: string; shared?: boolean }) => Promise<void> }) {
  const [shared, setShared] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(splitDay(day < today ? today : day));
  const [time, setTime] = useState("06:00");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string>();
  async function save() {
    const d = toDay(date);
    const t = typed ? parseTime(typed) : time;
    if (title.trim().length < 2) return setError("Escribe qué te recuerdo.");
    if (!d) return setError("Revisa la fecha.");
    if (!t) return setError("Revisa la hora (por ejemplo 14:30).");
    const now = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    if (`${d}T${t}` <= `${today}T${p(now.getHours())}:${p(now.getMinutes())}`) return setError("Esa hora ya pasó: elige una más adelante.");
    await onSave({ title, date: d, time: t, shared });
  }
  return (
    <View style={{ gap: 14 }}>
      <Field label="¿Qué te recuerdo?" value={title} onChangeText={(v) => { setError(undefined); setTitle(v); }} maxLength={120}
        placeholder="Ej: Llamar al veterinario por la Mona" autoFocus />
      <DateField label="Día" value={date} onChange={(v) => { setError(undefined); setDate(v); }} />
      <View style={{ gap: 6 }}>
        <Txt w="semibold" size={14} color={colors.textMuted}>Hora del aviso</Txt>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          {TIMES.map((o) => <Chip key={o.t} label={o.label} active={!typed && time === o.t} onPress={() => { setError(undefined); setTyped(""); setTime(o.t); }} />)}
        </View>
        <Field label="U otra hora (ej: 14:30)" value={typed} onChangeText={(v) => { setError(undefined); setTyped(v.replace(/[^\d:]/g, "").slice(0, 5)); }}
          keyboardType="numbers-and-punctuation" placeholder="Opcional" />
      </View>
      {canShare ? (
        <View style={{ gap: 6 }}>
          <Txt w="semibold" size={14} color={colors.textMuted}>¿Para quién?</Txt>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Chip label="Solo para mí" active={!shared} onPress={() => setShared(false)} />
            <Chip label="Para todo el equipo" active={shared} onPress={() => setShared(true)} />
          </View>
          <Txt size={12} color={colors.textMuted}>{shared ? "Le llega a todos los que trabajan en la finca cuando su celular se sincronice." : "Lo ves en todos tus celulares, nadie más."}</Txt>
        </View>
      ) : null}
      {error ? <Txt w="semibold" size={14} color={colors.danger}>{error}</Txt> : null}
      <Button label="Guardar recordatorio" onPress={save} />
    </View>
  );
}

function Task({ item, today, late, done, onUntick, onOpen, onDo }: { item: AgendaItem; today: string; late?: boolean; done: boolean; onUntick: () => void; onOpen: () => void; onDo?: () => void }) {
  return (
    <View style={s.task}>
      <View style={{ flex: 1 }}>
        <Tap accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.detail}`} onPress={onOpen} style={s.taskMain}>
          <View style={[s.bar, { backgroundColor: late ? colors.urgent : barOf(item) }]} />
          <View style={{ flex: 1, gap: 2 }}>
            <Txt w="extrabold" size={15}>{item.title}</Txt>
            <Txt size={13} color={colors.textMuted}>{late ? `${item.detail} · desde el ${shortDate(item.date, today)}` : item.detail}</Txt>
          </View>
        </Tap>
        {done ? <View style={{ paddingLeft: 18, paddingTop: 4 }}><DoneLine text="✓ Marcada como hecha · desmarcar" onUntick={onUntick} /></View> : null}
      </View>
      {onDo ? (
        <Tap accessibilityRole="button" accessibilityLabel={`${done ? "Registrar" : "Hacer"}: ${item.title}`} onPress={onDo} hitSlop={6} style={s.doBtn}>
          <Txt w="extrabold" size={12} color={colors.link}>{done ? "Registrar" : "Hacer"}</Txt>
        </Tap>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  main: { paddingTop: 12, paddingHorizontal: 16, gap: 14 },
  calendar: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, gap: 8, ...shadow },
  calHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  nav: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.sand, alignItems: "center", justifyContent: "center" },
  week: { flexDirection: "row" },
  weekDay: { flex: 1, textAlign: "center" },
  cells: { flexDirection: "row", flexWrap: "wrap", rowGap: 2 },
  cell: { width: `${100 / 7}%`, height: 42, alignItems: "center", justifyContent: "center" },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", gap: 2 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  none: { padding: 18, borderRadius: radius.md, backgroundColor: colors.card },
  task: { flexDirection: "row", alignItems: "center", gap: 4, padding: 12, backgroundColor: colors.card, borderRadius: radius.md, ...shadow },
  taskMain: { flexDirection: "row", alignItems: "center", gap: 12 },
  bar: { width: 6, alignSelf: "stretch", borderRadius: 3 },
  addNote: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.selva, alignItems: "center", justifyContent: "center" },
  doBtn: { minHeight: 44, minWidth: 44, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
});
