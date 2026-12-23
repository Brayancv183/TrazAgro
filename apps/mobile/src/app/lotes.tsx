import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { animalLabel, colors, lotRotation, num, plural, shadow, todayDay, type Animal, type Lot, radius } from "@trazagro/shared";
import { deleteLot, listAnimals, listFarmEvents, listLots, moveAnimals, saveLot } from "../db/repo";
import { useFarm, useFarmId } from "../lib/farm";
import { useDbQuery } from "../lib/useDb";
import { Icon } from "../ui/Icon";
import { Banner, Button, Chip, EarTag, Empty, GreenHeader, Sheet, Txt, tagTone } from "../ui/kit";
import { Rise, Tap } from "../ui/motion";
import { ConfirmSheet } from "../ui/ConfirmSheet";
import { FField, HeaderAction, StatBox, StateChip } from "../ui/finca/parts";

const SWATCH = [colors.link, colors.info, colors.tierra, colors.rosa, colors.warn, colors.pasto];

/** "Lote 2 · Levante" → "L2"; "Potrero Alto" → "PA". */
function lotCode(name: string) {
  const n = /lote\s*(\d+)/i.exec(name);
  if (n) return `L${n[1]}`;
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

/** Lotes.dc: one card per lot with its swatch, state chip, three stats and two actions. */
export default function LotesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const farmId = useFarmId();
  const { can } = useFarm();
  const today = todayDay();
  const [editing, setEditing] = useState<Partial<Lot>>();
  const [moving, setMoving] = useState<Lot>();
  const [viewing, setViewing] = useState<Lot>();
  const [picked, setPicked] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [done, setDone] = useState<string>();
  const [removing, setRemoving] = useState<Lot>();
  const { data, reload } = useDbQuery(async (d) => ({ lots: await listLots(d, farmId), animals: await listAnimals(d, farmId), events: await listFarmEvents(d, farmId) }), [farmId]);
  const lots = data?.lots ?? [];
  const animals = data?.animals ?? [];
  const loose = animals.filter((a) => !a.lotId);
  const lotName = (a: Animal) => lots.find((l) => l.id === a.lotId)?.name.split(" · ")[0] ?? "Sin lote";

  // Who can go to the lot being filled, by name, tag or the lot they are in ("lote 1" lists that whole lot).
  const needle = q.trim().toLowerCase();
  const movable = animals.filter((a) => a.lotId !== moving?.id && (!needle || [a.name, a.tagVisual, lotName(a)].some((v) => v?.toLowerCase().includes(needle))));
  const allPicked = movable.length > 0 && movable.every((a) => picked.includes(a.id));
  const after = moving ? animals.filter((a) => a.lotId === moving.id).length + picked.length : 0;

  async function saveEditing(lot: LotInput) {
    await saveLot(db, { id: editing?.id, farmId, ...lot });
    setEditing(undefined);
    reload();
  }

  async function confirmRemove() {
    if (!removing) return;
    const left = await deleteLot(db, removing);
    setDone(left ? `Se eliminó ${removing.name}. ${plural(left, "animal quedó", "animales quedaron")} sin lote: pásalos a otro con «Mover animales».` : `Se eliminó ${removing.name}.`);
    setRemoving(undefined);
    reload();
  }

  async function confirmMove() {
    if (!moving) return;
    const chosen = animals.filter((a) => picked.includes(a.id));
    await moveAnimals(db, chosen, moving, todayDay());
    setDone(`${plural(chosen.length, "animal pasó", "animales pasaron")} a ${moving.name}`);
    setMoving(undefined);
    setPicked([]);
    reload();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <GreenHeader back waveHeight={40} title="Lotes y potreros"
          kicker={data ? `${plural(lots.length, "lote", "lotes")} · ${plural(animals.length, "animal", "animales")}`.toUpperCase() : "CARGANDO…"}
          right={<HeaderAction icon="map" label="Ver en mapa" onPress={() => router.push("/mapa")} />} />

        <View style={s.main}>
          {done ? <Rise><Banner icon="check" tone="ok" title={done} /></Rise> : null}
          {loose.length ? <Rise><Banner icon="info" tone="warn" title={`${plural(loose.length, "animal está", "animales están")} sin lote`} /></Rise> : null}

          {lots.map((l, i) => {
            const inLot = animals.filter((a) => a.lotId === l.id);
            const rot = lotRotation(l, animals, data?.events ?? [], today);
            const females = inLot.filter((a) => a.sex === "hembra").length;
            const rest = rot.state === "descanso";
            const over = l.capacity ? inLot.length - l.capacity : 0;
            const space = [l.hectares ? `${num(l.hectares)} ha${inLot.length ? ` · ${num(inLot.length / l.hectares)} animales por ha` : ""}` : "", l.capacity ? `le caben ${l.capacity}` : ""].filter(Boolean).join(" · ");
            const pct = rot.limit && rot.days !== undefined ? Math.min(100, (rot.days / rot.limit) * 100) : 0;
            return (
              <Rise key={l.id} index={i + 1}>
                <View style={s.card}>
                  <View style={s.top}>
                    <View style={[s.swatch, { backgroundColor: SWATCH[i % SWATCH.length] }]}><Txt w="extrabold" size={14} color={colors.onDark}>{lotCode(l.name)}</Txt></View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt w="extrabold" size={17} numberOfLines={1}>{l.name}</Txt>
                      <Txt size={13} color={colors.textMuted} numberOfLines={1}>{l.purpose || "Sin potrero ni uso anotado"}</Txt>
                    </View>
                    <StateChip label={rest ? "Descanso" : "Con ganado"} bg={rest ? colors.tierraSoft : colors.greenSoft} fg={rest ? colors.tierraDeep : colors.selva} />
                  </View>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <StatBox value={inLot.length} label={inLot.length === 1 ? "animal" : "animales"} />
                    <StatBox value={females} label={females === 1 ? "hembra" : "hembras"} />
                    <StatBox value={rot.days ?? "—"} label={rest ? "días en descanso" : "días con ganado"} />
                  </View>
                  {space ? <Txt size={13} color={colors.textMuted}>{space.charAt(0).toUpperCase() + space.slice(1)}</Txt> : null}
                  {over > 0 ? <Txt w="bold" size={13} color={colors.danger}>{`Está sobrecargado: ${over === 1 ? "sobra 1 animal" : `sobran ${over} animales`}`}</Txt> : null}
                  {rot.limit && rot.days === undefined ? (
                    <Txt size={13} color={colors.textMuted}>{`Aviso a los ${rot.limit} días ${rest ? "de descanso" : "con ganado"}. La cuenta empieza cuando muevas ganado ${rest ? "fuera de" : "a"} este lote.`}</Txt>
                  ) : rot.limit ? (
                    <View style={{ gap: 6 }} accessibilityLabel={`${rest ? "Descansando" : "Ocupado"} ${rot.days ?? 0} de ${rot.limit} días${rot.due ? ". Ya se cumplió" : ""}`}>
                      <View style={s.rotHead}>
                        <Txt w="bold" size={13} color={rot.due ? (rest ? colors.selva : colors.warn) : colors.textMuted}>
                          {rot.due ? (rest ? "Listo para volver a usarse" : "Toca rotar el ganado") : `${rest ? "Descansando" : "Ocupado"} ${rot.days ?? 0} de ${rot.limit} días`}
                        </Txt>
                        {!rot.due && rot.days !== undefined ? <Txt size={12} color={colors.textMuted}>{`faltan ${rot.limit - rot.days}`}</Txt> : null}
                      </View>
                      <View style={s.track}><View style={[s.fill, { width: `${pct}%`, backgroundColor: rot.due ? (rest ? colors.link : colors.warn) : rest ? colors.tierra : colors.pasto }]} /></View>
                    </View>
                  ) : can("lots") ? (
                    <Tap accessibilityRole="button" accessibilityLabel={`Activar aviso de rotación para ${l.name}`} onPress={() => setEditing(l)} style={s.rotSet}>
                      <Icon name="bell" color={colors.link} size={16} />
                      <Txt w="bold" size={13} color={colors.link}>Avisarme cuándo rotar</Txt>
                    </Tap>
                  ) : null}
                  <View style={s.actions}>
                    <View style={{ flex: 1 }}>
                      <Tap accessibilityRole="button" accessibilityLabel={`Ver animales de ${l.name}`} onPress={() => setViewing(l)} style={[s.action, { backgroundColor: colors.sand }]}>
                        <Txt w="extrabold" size={13}>Ver animales</Txt>
                      </Tap>
                    </View>
                    {can("animals") ? (
                      <View style={{ flex: 1 }}>
                        <Tap accessibilityRole="button" accessibilityLabel={`Mover animales a ${l.name}`} onPress={() => { setDone(undefined); setPicked([]); setQ(""); setMoving(l); }} style={[s.action, { backgroundColor: colors.greenSoft }]}>
                          <Txt w="extrabold" size={13} color={colors.selva}>Mover animales</Txt>
                        </Tap>
                      </View>
                    ) : null}
                    {inLot.length ? (
                      <Tap accessibilityRole="button" accessibilityLabel={`Compartir los animales de ${l.name}`} onPress={() => router.push({ pathname: "/animal/compartir", params: { lotId: l.id } })} style={s.edit}>
                        <Icon name="share" color={colors.text} size={18} />
                      </Tap>
                    ) : null}
                    {can("lots") ? (
                      <Tap accessibilityRole="button" accessibilityLabel={`Editar ${l.name}`} onPress={() => setEditing(l)} style={s.edit}>
                        <Icon name="edit" color={colors.text} size={18} />
                      </Tap>
                    ) : null}
                  </View>
                </View>
              </Rise>
            );
          })}
          {data && !lots.length ? <Empty title="Todavía no hay lotes" text="Agrupa tus animales por potrero o por etapa: ordeño, levante, ceba." /> : null}
          {can("lots") ? (
            <Rise index={lots.length + 1}>
              <Tap accessibilityRole="button" accessibilityLabel="Nuevo lote" onPress={() => setEditing({})} style={s.add}>
                <Icon name="plus" color={colors.tierraDeep} size={20} width={2.4} />
                <Txt w="extrabold" size={15} color={colors.tierraDeep}>Nuevo lote</Txt>
              </Tap>
            </Rise>
          ) : null}
        </View>
      </ScrollView>

      <Sheet open={!!editing} onClose={() => setEditing(undefined)} title={editing?.id ? "Editar lote" : "Nuevo lote"}>
        {editing ? <LotForm lot={editing} onSave={saveEditing}
          onDelete={editing.id ? () => { setDone(undefined); setRemoving(editing as Lot); setEditing(undefined); } : undefined} /> : null}
      </Sheet>

      <Sheet open={!!viewing} onClose={() => setViewing(undefined)} title={viewing?.name ?? ""}>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 8 }}>
          {animals.filter((a) => a.lotId === viewing?.id).map((a) => (
            <Tap key={a.id} accessibilityRole="link" accessibilityLabel={animalLabel(a)} style={s.row}
              onPress={() => { setViewing(undefined); router.push({ pathname: "/animal/[id]", params: { id: a.id } }); }}>
              <EarTag code={a.tagVisual} size={34} tone={tagTone(a.sex)} />
              <Txt w="bold" size={16} style={{ flex: 1 }}>{animalLabel(a)}</Txt>
              <Icon name="chevron" color={colors.textMuted} size={18} />
            </Tap>
          ))}
          {viewing && !animals.some((a) => a.lotId === viewing.id) ? <Empty title="Lote vacío" text="Este lote está en descanso." /> : null}
        </ScrollView>
      </Sheet>

      <Sheet open={!!moving} onClose={() => setMoving(undefined)} title={`¿Quiénes pasan a ${moving?.name ?? ""}?`}>
        <FField label="Buscar" value={q} onChangeText={setQ} placeholder="Nombre, arete o lote" />
        {movable.length ? (
          <View style={{ flexDirection: "row", marginVertical: 8 }}>
            <Chip label={allPicked ? "Quitar todos" : `Elegir ${needle ? `los ${movable.length} que salen` : `todos (${movable.length})`}`} active={allPicked}
              onPress={() => setPicked(allPicked ? picked.filter((id) => !movable.some((a) => a.id === id)) : [...new Set([...picked, ...movable.map((a) => a.id)])])} />
          </View>
        ) : null}
        <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
          {!movable.length ? <Txt size={14} color={colors.textMuted} style={{ textAlign: "center", padding: 16 }}>{needle ? "Ningún animal con ese nombre, arete o lote." : "Todos los animales ya están en este lote."}</Txt> : null}
          {movable.map((a) => {
            const on = picked.includes(a.id);
            return (
              <Tap key={a.id} accessibilityRole="checkbox" aria-checked={on} accessibilityState={{ checked: on }} accessibilityLabel={a.name ?? a.tagVisual}
                onPress={() => setPicked(on ? picked.filter((x) => x !== a.id) : [...picked, a.id])} style={[s.row, on && s.rowOn]}>
                <EarTag code={a.tagVisual} size={34} tone={tagTone(a.sex)} />
                <View style={{ flex: 1 }}>
                  <Txt w="bold" size={16}>{animalLabel(a)}</Txt>
                  <Txt size={13} color={colors.textMuted}>{lotName(a)}</Txt>
                </View>
                <View style={[s.radio, on && { borderColor: colors.selva }]}>{on ? <View style={s.dot} /> : null}</View>
              </Tap>
            );
          })}
        </ScrollView>
        {moving?.capacity && picked.length && after > moving.capacity ? (
          <Txt w="semibold" size={13} color={colors.danger}>{`Quedaría con ${after} animales y le caben ${moving.capacity}.`}</Txt>
        ) : null}
        <Button label={picked.length ? `Pasar ${plural(picked.length, "animal", "animales")}` : "Elige animales"} disabled={!picked.length} onPress={confirmMove} />
      </Sheet>
      {removing ? (() => {
        const n = animals.filter((a) => a.lotId === removing.id).length;
        return (
          <ConfirmSheet open onClose={() => setRemoving(undefined)} onConfirm={confirmRemove} confirmLabel="Sí, eliminar el lote"
            title={`¿Eliminar ${removing.name}?`}
            text={`${n ? `${plural(n, "animal que está ahí queda", "animales que están ahí quedan")} sin lote; ` : "El lote está vacío. "}la historia de cada animal no se borra. Se elimina también en los celulares de tu equipo.`} />
        );
      })() : null}
    </KeyboardAvoidingView>
  );
}

type LotInput = { name: string; purpose: string; maxDays?: number; restDays?: number; hectares?: number; capacity?: number };

function LotForm({ lot, onSave, onDelete }: { lot: Partial<Lot>; onSave: (lot: LotInput) => void; onDelete?: () => void }) {
  const [name, setName] = useState(lot.name ?? "");
  const [purpose, setPurpose] = useState(lot.purpose ?? "");
  const [maxDays, setMaxDays] = useState(lot.maxDays ? String(lot.maxDays) : "");
  const [restDays, setRestDays] = useState(lot.restDays ? String(lot.restDays) : "");
  const [hectares, setHectares] = useState(lot.hectares ? String(lot.hectares).replace(".", ",") : "");
  const [capacity, setCapacity] = useState(lot.capacity ? String(lot.capacity) : "");
  const ha = Number(hectares.replace(",", ".")) || 0;
  const days = (t: string) => Math.min(365, Number(t) || 0) || undefined;
  return (
    <View style={{ gap: 12 }}>
      <FField label="Nombre" value={name} onChangeText={setName} placeholder="Ej: Lote 2 · Levante" autoCapitalize="sentences" />
      <FField label="Potrero o uso (opcional)" value={purpose} onChangeText={setPurpose} placeholder="Ej: Potrero Alto, ordeño, ceba" />
      <Txt w="extrabold" size={15} style={{ marginTop: 4 }}>Tamaño (opcional)</Txt>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <FField label="Hectáreas" value={hectares} onChangeText={(t) => setHectares(t.replace(/[^\d.,]/g, "").replace(".", ",").slice(0, 8))} keyboardType="decimal-pad" placeholder="Ej: 3,5" />
        </View>
        <View style={{ flex: 1 }}>
          <FField label="¿Cuántos animales le caben?" value={capacity} onChangeText={(t) => setCapacity(t.replace(/\D/g, "").slice(0, 5))} keyboardType="number-pad" placeholder="Ej: 12" />
        </View>
      </View>
      <Txt size={12} color={colors.textMuted}>Tú sabes cuánto aguanta tu pasto: te avisamos cuando haya más animales de los que pongas aquí.</Txt>
      <Txt w="extrabold" size={15} style={{ marginTop: 4 }}>Rotación (opcional)</Txt>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <FField label="Avisar a los … días con ganado" value={maxDays} onChangeText={(t) => setMaxDays(t.replace(/\D/g, "").slice(0, 3))} keyboardType="number-pad" placeholder="Ej: 5" />
        </View>
        <View style={{ flex: 1 }}>
          <FField label="Días de descanso del potrero" value={restDays} onChangeText={(t) => setRestDays(t.replace(/\D/g, "").slice(0, 3))} keyboardType="number-pad" placeholder="Ej: 30" />
        </View>
      </View>
      <Txt size={12} color={colors.textMuted}>Te avisamos en Alertas e Inicio cuando toque sacar el ganado y cuando el potrero ya haya descansado. Déjalos vacíos si no quieres aviso.</Txt>
      <Button label="Guardar" disabled={!name.trim()} onPress={() => onSave({ name: name.trim(), purpose: purpose.trim(), maxDays: days(maxDays), restDays: days(restDays), hectares: ha > 0 && ha < 100000 ? ha : undefined, capacity: Number(capacity) || undefined })} />
      {onDelete ? <Button kind="ghost" icon="trash" label="Eliminar este lote" onPress={onDelete} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  main: { paddingTop: 16, paddingHorizontal: 16, gap: 12 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 12, ...shadow },
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
  swatch: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", gap: 8 },
  action: { height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  edit: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.sand, alignItems: "center", justifyContent: "center" },
  rotHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.sand, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4 },
  rotSet: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36, alignSelf: "flex-start" },
  add: { height: 56, borderRadius: 28, borderWidth: 2, borderStyle: "dashed", borderColor: colors.stone, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 2, borderColor: colors.line },
  rowOn: { borderColor: colors.selva },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.control, alignItems: "center", justifyContent: "center" },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.selva },
});
