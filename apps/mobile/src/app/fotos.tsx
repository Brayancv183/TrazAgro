import { useState } from "react";
import { Image, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { animalLabel, appliedProduct, colors, fonts, shadow, shortDate, todayDay, TRASH_DAYS, type AnimalEvent, type EventType, radius } from "@trazagro/shared";
import { deletePhoto, listPhotos, type Photo } from "../db/photos";
import { getAnimal, listAnimals, listFarmEvents, listProducts } from "../db/repo";
import { useFarm, useFarmId } from "../lib/farm";
import { useDbQuery } from "../lib/useDb";
import { CalendarRange, type DayRange } from "../ui/CalendarRange";
import { Icon } from "../ui/Icon";
import { Button, Chip, Empty, GreenHeader, Sheet, Txt } from "../ui/kit";
import { Rise, Tap } from "../ui/motion";
import { ZoomImage } from "../ui/ZoomImage";

type Filter = "todas" | "salud" | "peso" | "repro" | "nota" | "animal";

const LABEL: Partial<Record<EventType, string>> = {
  vacuna: "Vacuna", tratamiento: "Tratamiento", desparasitacion: "Desparasitación", pesaje: "Pesaje", parto: "Parto",
  servicio: "Servicio", diagnostico: "Palpación", secado: "Secado", nota: "Nota", traslado: "Cambio de lote", baja: "Baja", aborto: "Aborto",
};
const GROUP: Partial<Record<EventType, Filter>> = {
  vacuna: "salud", tratamiento: "salud", desparasitacion: "salud", pesaje: "peso", parto: "repro", servicio: "repro", diagnostico: "repro", secado: "repro", aborto: "repro", nota: "nota",
};
const FILTERS: { id: Filter; label: string }[] = [
  { id: "todas", label: "Todas" }, { id: "salud", label: "Salud" }, { id: "peso", label: "Pesajes" },
  { id: "repro", label: "Partos y servicios" }, { id: "nota", label: "Notas" }, { id: "animal", label: "Del animal" },
];
const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

/**
 * Fotos documentales: every photo of the farm (or of one animal with `?animalId=`), as evidence for the trazabilidad.
 * Photos taken while registering an event carry that event (type, product, dose, date); the rest are the animal's
 * own photos ("Cómo ha crecido"). Grouped by month, newest first.
 */
export default function FotosScreen() {
  const { animalId, farmId: farmParam } = useLocalSearchParams<{ animalId?: string; farmId?: string }>();
  const farmId = useFarmId(farmParam);
  const db = useSQLiteContext();
  const router = useRouter();
  const canEdit = useFarm().can("animals");
  const today = todayDay();
  const { width } = useWindowDimensions();
  const tileW = (Math.min(width, 640) - 42) / 2;
  const [filter, setFilter] = useState<Filter>("todas");
  const [open, setOpen] = useState<Photo>();
  const [q, setQ] = useState("");
  // Dates come from a calendar: one day, or a range (first tap = from, second = to).
  const [range, setRange] = useState<DayRange>({});
  const [picking, setPicking] = useState(false);
  // "Entre fechas": the same day / month / year boxes as in the forms.

  const { data, reload } = useDbQuery(async (d) => {
    const [photos, animals, events, products, animal] = await Promise.all([
      listPhotos(d, farmId, animalId).then((ps) => ps.filter((p) => !p.doc)), listAnimals(d, farmId), listFarmEvents(d, farmId), listProducts(d, farmId),
      animalId ? getAnimal(d, animalId) : Promise.resolve(null),
    ]);
    const [trash] = await d.getAllAsync<{ n: number }>("SELECT COUNT(*) AS n FROM photos WHERE farm_id = ? AND deleted_at IS NOT NULL", farmId);
    return { photos, animals, events: new Map(events.map((e) => [e.id, e])), products, animal, trash: trash?.n ?? 0 };
  }, [farmId, animalId]);

  const eventOf = (p: Photo) => (p.eventId ? data?.events.get(p.eventId) : undefined);
  const groupOf = (p: Photo): Filter => { const e = eventOf(p); return e ? GROUP[e.type] ?? "nota" : "animal"; };
  const nameOf = (id?: string) => { const a = data?.animals.find((x) => x.id === id); return a ? `${animalLabel(a)}${a.tagVisual && a.name ? ` #${a.tagVisual}` : ""}` : "Animal"; };
  const titleOf = (p: Photo) => { const e = eventOf(p); return e ? LABEL[e.type] ?? "Registro" : p.note ?? "Foto del animal"; };
  const detailOf = (e?: AnimalEvent) => {
    if (!e) return undefined;
    const product = appliedProduct(e, data?.products ?? []);
    return [product?.name, e.dose, e.weightKg ? `${e.weightKg} kg` : undefined, e.type === "nota" ? e.notes : undefined].filter(Boolean).join(" · ") || undefined;
  };
  const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const needle = norm(q.trim());
  const since = range.from ?? "0000";
  const until = range.to ?? range.from ?? "9999";
  const rangeLabel = !range.from ? "Todas las fechas" : !range.to || range.to === range.from ? shortDate(range.from, today) : `${shortDate(range.from, today)} – ${shortDate(range.to, today)}`;
  // Words match the animal, the record type, the product, the dose, the note and the date as written ("12 nov").
  const words = (p: Photo) => { const e = eventOf(p); return norm([nameOf(p.animalId), titleOf(p), detailOf(e), p.note, shortDate(p.createdAt.slice(0, 10))].filter(Boolean).join(" ")); };
  const photos = (data?.photos ?? []).filter((p) => (filter === "todas" || groupOf(p) === filter) && p.createdAt.slice(0, 10) >= since && p.createdAt.slice(0, 10) <= until && (!needle || words(p).includes(needle)));
  const months = new Map<string, Photo[]>();
  for (const p of photos) {
    const k = p.createdAt.slice(0, 7);
    months.set(k, [...(months.get(k) ?? []), p]);
  }
  const used = new Set((data?.photos ?? []).map(groupOf));
  const ev = open ? eventOf(open) : undefined;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        <GreenHeader back kicker="TRAZABILIDAD CON EVIDENCIA" title="Fotos" accent="documentales" waveHeight={40}>
          <Txt w="semibold" size={14} color={colors.onDarkMuted}>
            {data?.animal ? `De ${nameOf(data.animal.id)} · ${data.photos.length} ${data.photos.length === 1 ? "foto" : "fotos"}` : `${data?.photos.length ?? 0} ${data?.photos.length === 1 ? "foto" : "fotos"} de la finca`}
          </Txt>
        </GreenHeader>

        <View style={s.search}>
          <Icon name="search" color={colors.textMuted} size={20} />
          <TextInput maxFontSizeMultiplier={1.2} value={q} onChangeText={setQ} placeholder="Buscar: animal, producto, nota o fecha" placeholderTextColor={colors.hint}
            accessibilityLabel="Buscar fotos" style={[s.searchInput, { fontFamily: fonts.regular }, { outlineStyle: "none" } as never]} />
          {q ? <Tap accessibilityRole="button" accessibilityLabel="Borrar búsqueda" onPress={() => setQ("")} hitSlop={8}><Icon name="x" color={colors.textMuted} size={18} width={2.4} /></Tap> : null}
        </View>
        {data?.trash ? (
          <Tap accessibilityRole="link" accessibilityLabel={`Abrir la papelera, ${data.trash} fotos`} onPress={() => router.push({ pathname: "/papelera", params: { farmId } })} style={s.trashLink}>
            <Icon name="trash" color={colors.textMuted} size={18} />
            <Txt w="semibold" size={14} color={colors.textMuted} style={{ flex: 1 }}>{`Papelera: ${data.trash} ${data.trash === 1 ? "foto" : "fotos"} (se pueden restaurar ${TRASH_DAYS} días)`}</Txt>
            <Icon name="chevron" color={colors.textMuted} size={16} />
          </Tap>
        ) : null}
        <View style={s.dates}>
          <Tap accessibilityRole="button" accessibilityLabel={`Fechas: ${rangeLabel}. Abrir calendario`} onPress={() => setPicking(true)} style={s.datesOpen}>
            <Icon name="calendar" color={colors.selva} size={20} />
            <Txt w="bold" size={15} style={{ flex: 1 }}>{rangeLabel}</Txt>
            {range.from ? null : <Icon name="down" color={colors.textMuted} size={18} />}
          </Tap>
          {range.from ? (
            <Tap accessibilityRole="button" accessibilityLabel="Quitar fechas" onPress={() => setRange({})} hitSlop={8}><Icon name="x" color={colors.textMuted} size={18} width={2.4} /></Tap>
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {FILTERS.filter((f) => f.id === "todas" || used.has(f.id)).map((f) => <Chip key={f.id} label={f.label} active={filter === f.id} onPress={() => setFilter(f.id)} />)}
        </ScrollView>

        <View style={{ paddingHorizontal: 16, gap: 18 }}>
          {data && !photos.length && (needle || range.from) ? (
            <Empty title="Sin resultados" text="No hay fotos con esa búsqueda o en esas fechas. Prueba con otra palabra o quita las fechas." />
          ) : null}
          {data && !data.photos.length ? (
            <Empty title="Todavía no hay fotos" text="Agrega una foto al registrar una vacuna, un pesaje o un parto, o desde la ficha del animal. Aquí quedan como evidencia." />
          ) : null}
          {[...months.entries()].map(([month, list], gi) => (
            <Rise key={month} index={gi} style={{ gap: 10 }}>
              <Txt w="extrabold" size={18}>{`${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`}</Txt>
              <View style={s.grid}>
                {list.map((p) => {
                  const e = eventOf(p);
                  return (
                    <Tap key={p.id} accessibilityRole="button" accessibilityLabel={`${titleOf(p)}, ${nameOf(p.animalId)}, ${shortDate(p.createdAt.slice(0, 10), today)}`}
                      onPress={() => setOpen(p)} style={[s.tile, { width: tileW }]}>
                      <Image source={{ uri: p.uri }} style={s.img} resizeMode="cover" />
                      <View style={[s.kind, { backgroundColor: e ? colors.selva : colors.tierra }]}>
                        <Txt w="bold" size={11} color={colors.onDark}>{e ? LABEL[e.type] ?? "Registro" : "Animal"}</Txt>
                      </View>
                      <View style={{ padding: 10, gap: 2 }}>
                        <Txt w="extrabold" size={14} numberOfLines={1}>{animalId ? detailOf(e) ?? titleOf(p) : nameOf(p.animalId)}</Txt>
                        <Txt size={12} color={colors.textMuted} numberOfLines={1}>{shortDate(p.createdAt.slice(0, 10), today)}</Txt>
                      </View>
                    </Tap>
                  );
                })}
              </View>
            </Rise>
          ))}
        </View>
      </ScrollView>

      <Sheet open={picking} onClose={() => setPicking(false)} title="Elige las fechas">
        <View style={{ gap: 12 }}>
          <Txt size={13} color={colors.textMuted}>Toca un día, o el primero y el último para ver varios días.</Txt>
          <CalendarRange value={range} onChange={setRange} max={today} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}><Button kind="ghost" label="Quitar fechas" onPress={() => { setRange({}); setPicking(false); }} /></View>
            <View style={{ flex: 1 }}><Button label="Ver fotos" icon="check" onPress={() => setPicking(false)} /></View>
          </View>
        </View>
      </Sheet>
      <Sheet open={!!open} onClose={() => setOpen(undefined)} title={open ? titleOf(open) : "Foto"}>
        {open ? (
          <View style={{ gap: 12 }}>
            <ZoomImage uri={open.uri} style={s.big} caption={`${titleOf(open)} · ${nameOf(open.animalId)}`} />
            <View style={s.info}>
              <Row k="Animal" v={nameOf(open.animalId)} />
              <Row k="Fecha" v={shortDate((ev?.date ?? open.createdAt.slice(0, 10)), today)} />
              {ev ? <Row k="Registro" v={LABEL[ev.type] ?? "Registro"} /> : null}
              {detailOf(ev) ? <Row k="Detalle" v={detailOf(ev)!} /> : null}
              {open.note && !ev ? <Row k="Nota" v={open.note} /> : null}
            </View>
            {open.animalId && !animalId ? (
              <Tap accessibilityRole="link" accessibilityLabel="Ver la ficha" onPress={() => { setOpen(undefined); router.push({ pathname: "/animal/[id]", params: { id: open.animalId! } }); }} style={s.link}>
                <Txt w="bold" size={15} color={colors.link}>Ver la ficha del animal ›</Txt>
              </Tap>
            ) : null}
            <Txt size={12} color={colors.textMuted}>{`Al borrarla va a la Papelera de la finca: deja de verse en todos los celulares y se puede restaurar durante ${TRASH_DAYS} días.`}</Txt>
            {canEdit ? (
              <Tap accessibilityRole="button" accessibilityLabel="Borrar foto" onPress={async () => { await deletePhoto(db, open.id); setOpen(undefined); reload(); }} style={s.del}>
                <Icon name="trash" color={colors.danger} size={18} />
                <Txt w="bold" size={15} color={colors.danger}>Enviar a la papelera</Txt>
              </Tap>
            ) : null}
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 6 }}>
      <Txt size={14} color={colors.textMuted}>{k}</Txt>
      <Txt w="bold" size={14} style={{ flexShrink: 1, textAlign: "right" }}>{v}</Txt>
    </View>
  );
}

const s = StyleSheet.create({
  trashLink: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 20, marginBottom: 8, minHeight: 40 },
  datesOpen: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  dates: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 16, marginBottom: 4, paddingHorizontal: 14, minHeight: 48, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: colors.line },
  chips: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14, gap: 8 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, height: 50, marginHorizontal: 16, marginTop: 12, paddingHorizontal: 16, backgroundColor: colors.card, borderRadius: 25, ...shadow },
  searchInput: { flex: 1, minWidth: 0, fontSize: 15, color: colors.text, height: 48 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { backgroundColor: colors.card, borderRadius: radius.md, overflow: "hidden", ...shadow },
  img: { width: "100%", aspectRatio: 4 / 3, backgroundColor: colors.sand },
  kind: { position: "absolute", top: 8, left: 8, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  big: { width: "100%", aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: colors.sand },
  info: { backgroundColor: colors.crema, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 6 },
  link: { minHeight: 44, justifyContent: "center" },
  del: { height: 52, borderRadius: 26, borderWidth: 1.5, borderColor: colors.dangerSoft, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
});
