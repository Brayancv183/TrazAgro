import { useEffect, useState } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { animalLabel, canHaveCalved, colors, todayDay, type Animal, type AnimalOrigin, type AnimalSex, type Lot } from "@trazagro/shared";
import { DuplicateTagError, getAnimal, listAnimals, listLots, updateAnimal } from "../../db/repo";
import { RequireWrite } from "../../ui/NoPermission";
import { DateField, splitDay, toDay, type DayParts } from "../../ui/DateField";
import { Chip, Txt } from "../../ui/kit";
import { Icon } from "../../ui/Icon";
import { Rise, Tap } from "../../ui/motion";
import { BarGhost, BarMain, BottomBar, CalvingsPicker, ChoiceCard, Note, SelectField, WizardHeader, WizField } from "../../ui/animales/parts";

/** Labels offered with one tap; the farmer can also write their own. */
const SUGGESTED_TAGS = ["Para venta", "Buena lechera", "Reproductora", "Engorde", "Descarte", "Cuidado especial"];

/** Corrects an animal's data: ear tag, RFID, name, sex, breed, birth date, lot, origin, mother, sire and labels. Same look as the new-animal wizard. */
function EditarAnimalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const [animal, setAnimal] = useState<Animal>();
  const [lots, setLots] = useState<Lot[]>([]);
  const [tag, setTag] = useState("");
  const [rfid, setRfid] = useState("");
  const [name, setName] = useState("");
  const [sex, setSex] = useState<AnimalSex>("hembra");
  const [breed, setBreed] = useState("");
  const [birth, setBirth] = useState<DayParts>(splitDay(todayDay()));
  const [lotId, setLotId] = useState<string>();
  const [sire, setSire] = useState("");
  const [origin, setOrigin] = useState<AnimalOrigin>("nacido");
  const [motherId, setMotherId] = useState<string>();
  const [mothers, setMothers] = useState<Animal[]>([]);
  const [prior, setPrior] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState("");
  const [error, setError] = useState<string>();

  useEffect(() => {
    getAnimal(db, id).then(async (a) => {
      if (!a) return;
      setAnimal(a);
      setLots(await listLots(db, a.farmId));
      // Possible mothers: other females of the farm born before this animal.
      setMothers((await listAnimals(db, a.farmId)).filter((m) => m.sex === "hembra" && m.id !== a.id && m.birthDate < a.birthDate));
      setTag(a.tagVisual ?? "");
      setRfid(a.rfid ?? "");
      setName(a.name ?? "");
      setSex(a.sex);
      setBreed(a.breed ?? "");
      setBirth(splitDay(a.birthDate));
      setLotId(a.lotId);
      setSire(a.sireNote ?? "");
      setOrigin(a.origin);
      setMotherId(a.motherId);
      setPrior(a.priorCalvings ?? 0);
      setTags(a.tags ?? []);
    });
  }, [db, id]);

  const close = () => (router.canGoBack() ? router.back() : router.replace({ pathname: "/animal/[id]", params: { id } }));
  const day = toDay(birth);
  const asksCalvings = !!day && canHaveCalved(sex, day, todayDay());
  const addTag = (t: string) => {
    const clean = t.trim().replace(/\s+/g, " ").slice(0, 24);
    if (!clean || tags.some((x) => x.toLowerCase() === clean.toLowerCase())) return setNewTag("");
    setTags([...tags, clean]);
    setNewTag("");
  };

  async function save() {
    if (!animal) return;
    if (tag.trim() && !/^\d{3,10}$/.test(tag.trim())) return setError("El arete lleva solo números (de 3 a 10).");
    if (!day || day > todayDay()) return setError("Revisa la fecha de nacimiento.");
    try {
      await updateAnimal(db, animal, { tagVisual: tag.trim(), rfid: rfid.trim(), name: name.trim(), sex, breed: breed.trim(), birthDate: day, lotId, sireNote: sire.trim(), origin, motherId, priorCalvings: asksCalvings ? prior : undefined, tags });
      close();
    } catch (e) {
      setError(e instanceof DuplicateTagError ? `Ese arete o chip del arete ya lo tiene ${animalLabel(e.existing)}.` : "No se pudo guardar. Intenta de nuevo.");
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
        <WizardHeader kicker="EDITAR DATOS" icon="back" closeLabel="Volver" onClose={close} />
        <Rise style={{ paddingHorizontal: 16, gap: 12 }}>
          <Txt w="extrabold" size={28} style={{ letterSpacing: -0.56 }}>{animal ? animalLabel(animal) : "Animal"}</Txt>
          {error ? <Note icon="alert" tone="danger">{error}</Note> : null}
          <View style={s.two}>
            <View style={{ flex: 1 }}><WizField label="Número del arete" value={tag} onChangeText={(t) => { setError(undefined); setTag(t.replace(/\D/g, "")); }} keyboardType="number-pad" placeholder="Ej: 00123" /></View>
            <View style={{ flex: 1 }}><WizField label="Nombre (opcional)" value={name} onChangeText={setName} placeholder="Ej: Lola" autoCapitalize="words" /></View>
          </View>
          <WizField label="Chip del arete (opcional)" value={rfid} onChangeText={(t) => { setError(undefined); setRfid(t); }} placeholder="Ej: 985 2024 00123" />
          <View role="group" accessibilityLabel="Sexo" style={s.two}>
            <View style={{ flex: 1 }}><ChoiceCard label="Hembra" on={sex === "hembra"} onPress={() => setSex("hembra")} /></View>
            <View style={{ flex: 1 }}><ChoiceCard label="Macho" on={sex === "macho"} onPress={() => setSex("macho")} /></View>
          </View>
          <WizField label="Raza" value={breed} onChangeText={setBreed} placeholder="Ej: Normando" autoCapitalize="words" />
          <DateField label="Fecha de nacimiento" value={birth} onChange={(v) => { setError(undefined); setBirth(v); }} />
          {asksCalvings ? (
            <CalvingsPicker value={prior} onChange={setPrior} label="¿Cuántas veces había parido antes de registrarla?" hint="Con 1 o más queda como vaca. Los partos que ya anotaste en la app se suman aparte." />
          ) : null}
          {lots.length ? (
            <SelectField label="Lote" value={lotId ?? ""} sheetTitle="¿En qué lote está?"
              options={[...(lotId ? [] : [{ id: "", label: "Sin lote" }]), ...lots.map((l) => ({ id: l.id, label: l.name }))]}
              onChange={(v) => setLotId(v || undefined)} />
          ) : null}
          <Txt w="semibold" size={14} color={colors.textMuted}>Origen</Txt>
          <View role="group" accessibilityLabel="Origen" style={s.two}>
            <View style={{ flex: 1 }}><ChoiceCard label="Nació en la finca" on={origin === "nacido"} onPress={() => setOrigin("nacido")} /></View>
            <View style={{ flex: 1 }}><ChoiceCard label="Comprado" on={origin === "comprado"} onPress={() => setOrigin("comprado")} /></View>
          </View>
          <SelectField label="Madre (opcional)" value={motherId ?? ""} sheetTitle="¿Quién es la madre?"
            options={[{ id: "", label: "No registrada" }, ...mothers.map((m) => ({ id: m.id, label: `${animalLabel(m)}${m.tagVisual && m.name ? ` · #${m.tagVisual}` : ""}` }))]}
            onChange={(v) => setMotherId(v || undefined)} />
          <WizField label="Padre o pajilla (opcional)" value={sire} onChangeText={setSire} placeholder="Ej: Toro Capitán o pajilla 7HO1234" />

          <Txt w="semibold" size={14} color={colors.textMuted}>Etiquetas (opcional)</Txt>
          {tags.length ? (
            <View style={s.wrap}>
              {tags.map((t) => (
                <Tap key={t} accessibilityRole="button" accessibilityLabel={`Quitar etiqueta ${t}`} onPress={() => setTags(tags.filter((x) => x !== t))} style={s.tag}>
                  <Txt w="bold" size={14} color={colors.selva}>{t}</Txt>
                  <Icon name="x" color={colors.selva} size={14} width={2.6} />
                </Tap>
              ))}
            </View>
          ) : null}
          <View style={[s.two, { alignItems: "flex-end" }]}>
            <View style={{ flex: 1 }}><WizField label="Escribe una etiqueta" value={newTag} onChangeText={setNewTag} placeholder="Ej: Hija de Rosa" onSubmitEditing={() => addTag(newTag)} returnKeyType="done" /></View>
            <Tap accessibilityRole="button" accessibilityLabel="Agregar etiqueta" disabled={!newTag.trim()} onPress={() => addTag(newTag)} style={[s.addTag, !newTag.trim() && { opacity: 0.4 }]}>
              <Icon name="plus" color={colors.onDark} size={22} width={2.6} />
            </Tap>
          </View>
          <View style={s.wrap}>
            {SUGGESTED_TAGS.filter((t) => !tags.includes(t)).map((t) => <Chip key={t} label={`+ ${t}`} onPress={() => addTag(t)} />)}
          </View>
          <Txt size={14} color={colors.textMuted} style={{ textAlign: "center" }}>Se guarda en el teléfono y se sube cuando haya señal.</Txt>
        </Rise>
      </ScrollView>
      <BottomBar>
        <BarGhost label="Cancelar" onPress={close} />
        <BarMain label="Guardar cambios" onPress={save} />
      </BottomBar>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  two: { flexDirection: "row", gap: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 38, paddingHorizontal: 14, borderRadius: 19, backgroundColor: colors.limaSoft },
  addTag: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.selva, alignItems: "center", justifyContent: "center" },
});

export default function Screen() {
  return <RequireWrite table="animals"><EditarAnimalScreen /></RequireWrite>;
}
