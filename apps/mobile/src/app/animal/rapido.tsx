import { useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { addDays, canHaveCalved, colors, fonts, plural, todayDay, type AnimalSex, type PlanId, radius } from "@trazagro/shared";
import { createAnimal, DuplicateTagError, listLots } from "../../db/repo";
import { useFarmId } from "../../lib/farm";
import { checkNewAnimal, type AskOwner } from "../../lib/plan";
import { useDbQuery } from "../../lib/useDb";
import { Icon } from "../../ui/Icon";
import { Banner, Chip, Txt } from "../../ui/kit";
import { Tap } from "../../ui/motion";
import { RequireWrite } from "../../ui/NoPermission";
import { PlanSheet } from "../../ui/PlanSheet";
import { BarGhost, BarMain, BottomBar, CalvingsPicker, SelectField, WizardHeader, WizField } from "../../ui/animales/parts";

/** Approximate age → birth date, for farmers who do not know the exact day. */
const AGES: { id: string; label: string; days: number }[] = [
  { id: "cria", label: "Cría (<1 año)", days: 180 }, { id: "1", label: "1-2 años", days: 545 },
  { id: "2", label: "2-3 años", days: 910 }, { id: "3", label: "3+ años", days: 1460 },
];

interface Row { key: number; tag: string; name: string; sex: AnimalSex; age: string; prior: number }
let next = 1;
const blank = (tag = ""): Row => ({ key: next++, tag, name: "", sex: "hembra", age: "2", prior: 0 });

const birthOf = (r: Row, today: string) => addDays(today, -(AGES.find((a) => a.id === r.age)?.days ?? 900));

/**
 * Registro rápido: many animals in one screen, without the 4-step wizard. Common data (raza, lote, origen) once at the
 * top; each row is ear tag, name (optional), sex and approximate age. A Bluetooth reader can add rows one after another.
 */
function RapidoScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const farmId = useFarmId();
  const today = todayDay();
  const reader = useRef<ComponentRef<typeof TextInput>>(null);
  const [rows, setRows] = useState<Row[]>([blank(), blank(), blank()]);
  const [breed, setBreed] = useState("");
  const [lotId, setLotId] = useState<string>();
  const [origin, setOrigin] = useState<"nacido" | "comprado">("nacido");
  const [scan, setScan] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ created: number; problems: string[] }>();
  const [plan, setPlan] = useState<{ kind: "limit" | "gift"; title: string; text: string; need?: PlanId; askOwner?: AskOwner }>();
  const { data: lots } = useDbQuery((d) => listLots(d, farmId), [farmId]);

  const set = (key: number, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const filled = rows.filter((r) => r.tag.trim() || r.name.trim());

  function addScanned() {
    const t = scan.replace(/\s/g, "");
    if (!t) return;
    setRows((r) => {
      const empty = r.find((x) => !x.tag.trim() && !x.name.trim());
      return empty ? r.map((x) => (x.key === empty.key ? { ...x, tag: t } : x)) : [...r, blank(t)];
    });
    setScan("");
    setTimeout(() => reader.current?.focus(), 30);
  }

  async function save() {
    if (!filled.length) return;
    setBusy(true);
    const problems: string[] = [];
    let created = 0;
    for (const r of filled) {
      const tag = r.tag.replace(/\D/g, "");
      if (r.tag.trim() && !/^\d{3,10}$/.test(tag)) { problems.push(`${r.tag}: el arete lleva solo números (3 a 10).`); continue; }
      const allowed = await checkNewAnimal(db, farmId);
      if (!allowed.ok) { setPlan({ kind: "limit", title: allowed.title, text: allowed.text, need: allowed.need, askOwner: allowed.askOwner }); problems.push(`${r.tag || r.name}: no se guardó por el límite del plan.`); break; }
      if (allowed.notice) setPlan({ kind: "gift", ...allowed.notice });
      try {
        await createAnimal(db, {
          farmId, lotId, tagVisual: tag || undefined, name: r.name.trim() || undefined, sex: r.sex, breed: breed.trim() || undefined,
          birthDate: birthOf(r, today), origin, priorCalvings: canHaveCalved(r.sex, birthOf(r, today), today) ? r.prior : undefined,
        });
        created++;
      } catch (e) {
        problems.push(e instanceof DuplicateTagError ? `${tag}: ese arete ya existe en la finca.` : `${r.tag || r.name}: no se pudo guardar.`);
      }
    }
    setBusy(false);
    setResult({ created, problems });
    if (created) setRows([blank(), blank(), blank()]);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ paddingBottom: 130 }} keyboardShouldPersistTaps="handled">
        <WizardHeader kicker="REGISTRO RÁPIDO" icon="back" closeLabel="Volver" onClose={() => (router.canGoBack() ? router.back() : router.replace("/animales"))} />
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <Txt w="extrabold" size={26}>Varios animales a la vez</Txt>
          <Txt size={14} color={colors.textMuted}>Escribe solo lo que sepas. La fecha de nacimiento se calcula con la edad aproximada; luego la corriges en la ficha si hace falta.</Txt>
          {result ? (
            <Banner icon={result.created ? "check" : "alert"} tone={result.created ? "ok" : "warn"}
              title={result.created ? `${plural(result.created, "animal guardado", "animales guardados")}` : "No se guardó ningún animal"}
              text={result.problems.length ? result.problems.join("\n") : undefined} />
          ) : null}

          <Txt w="extrabold" size={16}>Para todos</Txt>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}><WizField label="Raza (opcional)" value={breed} onChangeText={setBreed} placeholder="Ej: Gyr" autoCapitalize="words" /></View>
            <View style={{ flex: 1 }}>
              {lots?.length ? <SelectField label="Lote" value={lotId ?? ""} options={[{ id: "", label: "Sin lote" }, ...lots.map((l) => ({ id: l.id, label: l.name }))]} onChange={(v) => setLotId(v || undefined)} /> : null}
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Chip label="Nacieron en la finca" active={origin === "nacido"} onPress={() => setOrigin("nacido")} />
            <Chip label="Comprados" active={origin === "comprado"} onPress={() => setOrigin("comprado")} />
          </View>

          <View style={s.scan}>
            <Icon name="scan" color={colors.selva} size={22} />
            <TextInput maxFontSizeMultiplier={1.2} ref={reader} value={scan} onChangeText={setScan} onSubmitEditing={addScanned} blurOnSubmit={false} returnKeyType="next"
              placeholder="Lector: lee los aretes seguidos" placeholderTextColor={colors.hint} accessibilityLabel="Leer aretes seguidos con el lector"
              style={[s.scanInput, { fontFamily: fonts.semibold }, { outlineStyle: "none" } as never]} />
            <Tap accessibilityRole="button" accessibilityLabel="Agregar arete leído" onPress={addScanned} style={s.scanBtn}><Icon name="plus" color={colors.onDark} size={18} width={2.6} /></Tap>
          </View>

          <Txt w="extrabold" size={16}>{`Animales (${filled.length})`}</Txt>
          {rows.map((r, i) => (
            <View key={r.key} style={s.row}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Txt w="extrabold" size={14} color={colors.textMuted} style={{ width: 22 }}>{i + 1}</Txt>
                <TextInput maxFontSizeMultiplier={1.2} value={r.tag} onChangeText={(t) => set(r.key, { tag: t.replace(/[^\d]/g, "") })} keyboardType="number-pad"
                  placeholder="Arete" placeholderTextColor={colors.hint} accessibilityLabel={`Arete del animal ${i + 1}`} style={[s.input, { flex: 1, fontFamily: fonts.extrabold }, { outlineStyle: "none" } as never]} />
                <TextInput maxFontSizeMultiplier={1.2} value={r.name} onChangeText={(t) => set(r.key, { name: t })} autoCapitalize="words"
                  placeholder="Nombre" placeholderTextColor={colors.hint} accessibilityLabel={`Nombre del animal ${i + 1}`} style={[s.input, { flex: 1.2, fontFamily: fonts.semibold }, { outlineStyle: "none" } as never]} />
                <Tap accessibilityRole="button" accessibilityLabel={`Quitar animal ${i + 1}`} onPress={() => setRows((x) => (x.length > 1 ? x.filter((y) => y.key !== r.key) : [blank()]))} hitSlop={8}>
                  <Icon name="x" color={colors.textMuted} size={18} width={2.4} />
                </Tap>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Chip label="Hembra" active={r.sex === "hembra"} onPress={() => set(r.key, { sex: "hembra" })} />
                <Chip label="Macho" active={r.sex === "macho"} onPress={() => set(r.key, { sex: "macho" })} />
                {AGES.map((a) => <Chip key={a.id} label={a.label} active={r.age === a.id} onPress={() => set(r.key, { age: a.id })} />)}
              </View>
              {canHaveCalved(r.sex, birthOf(r, today), today) ? <CalvingsPicker value={r.prior} onChange={(prior) => set(r.key, { prior })} /> : null}
            </View>
          ))}
          <Tap accessibilityRole="button" accessibilityLabel="Agregar otra fila" onPress={() => setRows((r) => [...r, blank()])} style={s.add}>
            <Icon name="plus" color={colors.tierraDeep} size={18} width={2.4} />
            <Txt w="extrabold" size={14} color={colors.tierraDeep}>Agregar otro</Txt>
          </Tap>
          <Tap accessibilityRole="link" accessibilityLabel="Traer desde Excel" onPress={() => router.push("/ajustes")} style={{ alignSelf: "center", minHeight: 44, justifyContent: "center" }}>
            <Txt w="bold" size={14} color={colors.link}>¿Los tienes en Excel? Tráelos desde Ajustes y datos ›</Txt>
          </Tap>
        </View>
      </ScrollView>
      <BottomBar>
        <BarGhost label="Cancelar" onPress={() => (router.canGoBack() ? router.back() : router.replace("/animales"))} />
        <BarMain label={busy ? "Guardando…" : filled.length ? `Guardar ${plural(filled.length, "animal", "animales")}` : "Escribe al menos uno"} onPress={save} />
      </BottomBar>
      {plan ? <PlanSheet open onClose={() => setPlan(undefined)} kind={plan.kind} title={plan.title} text={plan.text} need={plan.need} askOwner={plan.askOwner} /> : null}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  scan: { flexDirection: "row", alignItems: "center", gap: 10, height: 54, paddingLeft: 16, paddingRight: 6, borderRadius: 27, backgroundColor: colors.card, borderWidth: 2, borderColor: colors.lima },
  scanInput: { flex: 1, minWidth: 0, fontSize: 15, color: colors.text, height: 50 },
  scanBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.selva, alignItems: "center", justifyContent: "center" },
  row: { gap: 8, padding: 10, borderRadius: radius.md, backgroundColor: colors.card },
  input: { height: 44, minWidth: 0, borderRadius: 22, paddingHorizontal: 14, backgroundColor: colors.crema, fontSize: 15, color: colors.text },
  add: { height: 50, borderRadius: 25, borderWidth: 2, borderStyle: "dashed", borderColor: colors.stone, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
});

export default function Screen() {
  return <RequireWrite table="animals"><RapidoScreen /></RequireWrite>;
}
