import { useMemo, useState } from "react";
import { FlatList, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { ageText, animalLabel, colors, num, plural, radius, todayDay, type Lot } from "@trazagro/shared";
import type { HerdRow } from "../../db/animales";
import { moveAnimals } from "../../db/repo";
import { Icon } from "../Icon";
import { Banner, EarTag, Empty, Pill, Sheet, tagTone, Txt } from "../kit";
import { Tap } from "../motion";

type Col = "arete" | "nombre" | "categoria" | "raza" | "edad" | "lote" | "peso" | "estado";
const COLS: { id: Col; label: string; flex: number }[] = [
  { id: "arete", label: "Arete", flex: 1.1 }, { id: "nombre", label: "Nombre", flex: 1.5 }, { id: "categoria", label: "Categoría", flex: 1 }, { id: "raza", label: "Raza", flex: 1 },
  { id: "edad", label: "Edad", flex: 1.1 }, { id: "lote", label: "Lote", flex: 1 }, { id: "peso", label: "Peso", flex: 0.8 }, { id: "estado", label: "Aviso", flex: 1.3 },
];
const TONE = { danger: 0, warn: 1, info: 2 } as const;
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** What a column sorts by. Animals without that data always go last. */
function keyOf(r: HerdRow, c: Col): string | number | undefined {
  switch (c) {
    case "arete": return r.a.tagVisual;
    case "nombre": return r.a.name?.toLowerCase();
    case "categoria": return r.category;
    case "raza": return r.a.breed?.toLowerCase();
    case "edad": return -Number(r.a.birthDate.replace(/-/g, ""));
    case "lote": return r.lotShort?.toLowerCase();
    case "peso": return r.weightKg;
    case "estado": return r.alert ? TONE[r.alert.tone] : undefined;
  }
}

/**
 * The herd on the computer: a table that sorts by any column, with boxes to do the same thing to many animals at once
 * (register an event, move them to a lot, share them).
 */
export function HerdTable({ rows, lots, canEdit, empty, onChanged }: { rows: HerdRow[]; lots: Lot[]; canEdit: boolean; empty: { title: string; text: string }; onChanged: () => void }) {
  const router = useRouter();
  const db = useSQLiteContext();
  const today = todayDay();
  const [sort, setSort] = useState<{ col: Col; down: boolean }>({ col: "arete", down: false });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [moving, setMoving] = useState(false);
  const [done, setDone] = useState<string>();

  const sorted = useMemo(() => [...rows].sort((x, y) => {
    const a = keyOf(x, sort.col), b = keyOf(y, sort.col);
    if (a === undefined || b === undefined) return a === b ? 0 : a === undefined ? 1 : -1;
    const n = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "es", { numeric: true });
    return sort.down ? -n : n;
  }), [rows, sort]);
  // Only what is on screen counts as chosen: a filter never leaves hidden animals inside an action.
  const chosen = sorted.filter((r) => picked.has(r.a.id));
  const all = rows.length > 0 && chosen.length === rows.length;
  const ids = chosen.map((r) => r.a.id).join(",");

  function toggle(id: string) {
    setDone(undefined);
    setPicked((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n; });
  }

  async function move(lot: Lot) {
    const go = chosen.filter((r) => r.a.lotId !== lot.id).map((r) => r.a);
    if (go.length) await moveAnimals(db, go, lot, today);
    setMoving(false);
    setPicked(new Set());
    setDone(go.length ? `${plural(go.length, "animal pasó", "animales pasaron")} a ${lot.name}` : `Ya estaban en ${lot.name}`);
    onChanged();
  }

  return (
    <View style={s.wrap}>
      {done ? <Banner icon="check" tone="ok" title={done} /> : null}
      <View style={s.bar}>
        <Txt w="bold" size={14} style={{ flex: 1 }}>{chosen.length ? `${plural(chosen.length, "animal elegido", "animales elegidos")}` : "Marca las casillas para hacer algo con varios animales a la vez"}</Txt>
        {chosen.length ? (
          <>
            {canEdit ? <Action label="Registrar" icon="syringe" onPress={() => router.push({ pathname: "/evento/nuevo", params: { animalIds: ids } })} /> : null}
            {canEdit && lots.length ? <Action label="Mover de lote" icon="lots" onPress={() => setMoving(true)} /> : null}
            <Action label="Compartir" icon="share" onPress={() => router.push({ pathname: "/animal/compartir", params: { ids } })} />
            <Action label="Quitar marcas" icon="x" onPress={() => setPicked(new Set())} />
          </>
        ) : null}
      </View>
      <View style={s.table}>
        <View style={[s.row, s.head]}>
          <Box on={all} some={chosen.length > 0} label={all ? "Quitar todos" : "Elegir todos"} onPress={() => { setDone(undefined); setPicked(all ? new Set() : new Set(rows.map((r) => r.a.id))); }} />
          {COLS.map((c) => {
            const on = sort.col === c.id;
            return (
              <View key={c.id} style={{ flex: c.flex }}>
                <Tap accessibilityRole="button" accessibilityLabel={`Ordenar por ${c.label}${on ? (sort.down ? ", de mayor a menor" : ", de menor a mayor") : ""}`} onPress={() => setSort({ col: c.id, down: on && !sort.down })} style={s.th}>
                  <Txt w="extrabold" size={12} color={on ? colors.selva : colors.textMuted}>{c.label}</Txt>
                  {on ? <Icon name={sort.down ? "down" : "up"} color={colors.selva} size={14} width={2.6} /> : null}
                </Tap>
              </View>
            );
          })}
        </View>
        <FlatList data={sorted} keyExtractor={(r) => r.a.id} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 90 }} initialNumToRender={30} extraData={picked}
          ListEmptyComponent={<Empty title={empty.title} text={empty.text} />}
          renderItem={({ item: r }) => {
            const on = picked.has(r.a.id);
            const label = animalLabel(r.a);
            const cells: Record<Col, string> = {
              arete: r.a.tagVisual ?? "Sin arete", nombre: r.a.name ?? "—", categoria: cap(r.category), raza: r.a.breed ?? "—", edad: ageText(r.a.birthDate, today),
              lote: r.lotShort ?? "Sin lote", peso: r.weightKg ? `${num(r.weightKg, 0)} kg` : "—", estado: r.alert?.label ?? "",
            };
            return (
              <View style={[s.row, on && { backgroundColor: colors.greenSoft }]}>
                <Box on={on} label={`Elegir a ${label}`} onPress={() => toggle(r.a.id)} />
                <Tap accessibilityRole="link" accessibilityLabel={`Ver ficha de ${label}`} onPress={() => router.push({ pathname: "/animal/[id]", params: { id: r.a.id } })} style={s.open}>
                  {COLS.map((c) => (
                    <View key={c.id} style={{ flex: c.flex, flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0, paddingRight: 8 }}>
                      {c.id === "arete" ? <EarTag code={r.a.tagVisual} size={26} tone={tagTone(r.a.sex)} /> : null}
                      {c.id === "estado" ? (r.alert ? <Pill label={r.alert.label} tone={r.alert.tone} /> : null)
                        : <Txt w={c.id === "nombre" ? "bold" : "regular"} size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{cells[c.id]}</Txt>}
                    </View>
                  ))}
                </Tap>
              </View>
            );
          }} />
      </View>

      <Sheet open={moving} onClose={() => setMoving(false)} title={`¿A qué lote pasan ${plural(chosen.length, "animal", "animales")}?`}>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 8 }}>
          {lots.map((l) => (
            <Tap key={l.id} accessibilityRole="button" accessibilityLabel={`Pasar a ${l.name}`} onPress={() => move(l)} style={s.lot}>
              <Txt w="bold" size={16} style={{ flex: 1 }}>{l.name}</Txt>
              <Icon name="chevron" color={colors.textMuted} size={18} />
            </Tap>
          ))}
        </ScrollView>
      </Sheet>
    </View>
  );
}

function Box({ on, some, label, onPress }: { on: boolean; some?: boolean; label: string; onPress: () => void }) {
  return (
    <Tap accessibilityRole="checkbox" accessibilityLabel={label} aria-checked={on} accessibilityState={{ checked: on }} onPress={onPress} style={s.boxTap}>
      <View style={[s.box, (on || some) && { backgroundColor: colors.selva, borderColor: colors.selva }]}>{on || some ? <Icon name={on ? "check" : "minus"} color={colors.onDark} size={13} width={3} /> : null}</View>
    </Tap>
  );
}

function Action({ label, icon, onPress }: { label: string; icon: "syringe" | "lots" | "share" | "x"; onPress: () => void }) {
  return (
    <Tap accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={s.action}>
      <Icon name={icon} color={colors.selva} size={16} />
      <Txt w="bold" size={13} color={colors.selva}>{label}</Txt>
    </Tap>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 16, paddingBottom: 16, gap: 10 },
  bar: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  action: { flexDirection: "row", alignItems: "center", gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.limaSoft },
  table: { flex: 1, backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.divider, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", minHeight: 50, borderBottomWidth: 1, borderBottomColor: colors.divider },
  head: { backgroundColor: colors.tint, minHeight: 44 },
  th: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44 },
  open: { flex: 1, flexDirection: "row", alignItems: "center", minHeight: 50 },
  boxTap: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  box: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, borderColor: colors.control, alignItems: "center", justifyContent: "center" },
  lot: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 16, borderRadius: radius.md, backgroundColor: colors.crema },
});
