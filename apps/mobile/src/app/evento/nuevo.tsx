import { useMemo, useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import Svg, { Circle, Text as SvgText } from "react-native-svg";
import {
  addDays, animalLabel, colors, doseToStock, doseUnits, fonts, monthsBetween, num, plural, REVACCINATE_DAYS, shadow, shortDate, SYMPTOMS, symptomLabel, todayDay, weightFromTape, weightSummary, withdrawalPreview,
  type Animal, type Product, type ProductKind, type Symptom, radius } from "@trazagro/shared";
import { findByTag, listAnimals, listFarmEvents, listLots, listProducts, recordEvents, type RecordableType } from "../../db/repo";
import { useFarmId } from "../../lib/farm";
import { RequireWrite } from "../../ui/NoPermission";
import { useDbQuery } from "../../lib/useDb";
import { DateField, splitDay, toDay } from "../../ui/DateField";
import { Icon, type IconName } from "../../ui/Icon";
import { Chip, EarTag, Field, Txt, tagTone } from "../../ui/kit";
import { Rise, Tap } from "../../ui/motion";
import { pickPhoto } from "../../ui/animales/photo";
import { StepDots } from "../../ui/StepDots";
import { SelectField } from "../../ui/animales/parts";
import { FlowBar, FlowHeader, HAIR, noOutline, RoundButton, SavedMark, SectionLabel, Tag } from "../../ui/campo/parts";
import { useDesktop } from "../../ui/web/desktop";
import { ZoomImage } from "../../ui/ZoomImage";

type Kind = RecordableType | "parto";

/** "¿Qué pasó?" tiles (Evento.dc): tinted round icon on a white 112 px card. */
const TYPES: { id: Kind; label: string; icon: IconName; bg: string; fg: string }[] = [
  { id: "vacuna", label: "Vacuna", icon: "syringe", bg: colors.limaSoft, fg: colors.selva },
  { id: "tratamiento", label: "Tratamiento", icon: "drop", bg: colors.rosaSoft, fg: colors.rosa },
  { id: "desparasitacion", label: "Desparasitar", icon: "bug", bg: colors.tierraSoft, fg: colors.tierra },
  { id: "pesaje", label: "Pesaje", icon: "scale", bg: colors.infoSoft, fg: colors.info },
  { id: "parto", label: "Parto", icon: "heart", bg: colors.rosaSoft, fg: colors.rosa },
  { id: "nota", label: "Nota", icon: "note", bg: colors.warnSoft, fg: colors.warn },
];

/** «No lo tengo en inventario» in the product list. */
const OTHER = "otro";

const PRODUCT_KIND: Partial<Record<Kind, ProductKind>> = { vacuna: "vacuna", tratamiento: "medicina", desparasitacion: "medicina" };

function RegistrarEventoScreen() {
  // animalIds (comma separated) comes from "Modo corral"; kind preselects the type from the Crear sheet.
  const { farmId: farmParam, animalId, animalIds, kind: kindParam } = useLocalSearchParams<{ farmId?: string; animalId?: string; animalIds?: string; kind?: Kind }>();
  const farmId = useFarmId(farmParam);
  const db = useSQLiteContext();
  const router = useRouter();
  const desktop = useDesktop();
  const today = todayDay();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const fromCorral = !!animalIds;

  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<Kind>(kindParam ?? "vacuna");
  const [selected, setSelected] = useState<string[]>(animalIds ? animalIds.split(",") : animalId ? [animalId] : []);
  const [productId, setProductId] = useState<string>();
  const [dose, setDose] = useState("");
  const [doseUnit, setDoseUnit] = useState<string>();
  // Vaccinated by someone else, or with a product that was never in the inventory: name and withdrawal days by hand.
  const [other, setOther] = useState({ name: "", milk: "", meat: "" });
  const [expiredOk, setExpiredOk] = useState(false);
  const [date, setDate] = useState(splitDay(today));
  const [weights, setWeights] = useState<Record<string, string>>({});
  // "cinta": the person types the heart girth in cm and the app fills the estimated kilos.
  const [weighBy, setWeighBy] = useState<"manual" | "cinta">("manual");
  const [girths, setGirths] = useState<Record<string, string>>({});
  const setGirth = (id: string, t: string) => {
    const cm = t.replace(/[^\d]/g, "").slice(0, 3);
    setGirths((g) => ({ ...g, [id]: cm }));
    const est = weightFromTape(Number(cm));
    setWeights((w) => ({ ...w, [id]: est ? String(est) : "" }));
  };
  const [notes, setNotes] = useState("");
  const [symptom, setSymptom] = useState<Symptom>();
  const [photo, setPhoto] = useState<string>();
  const [error, setError] = useState<string>();
  // Stock left is captured at save time: after reload() the product list already reflects the use.
  const [saved, setSaved] = useState<{ n: number; left?: number; kg?: number }>();

  const { data, reload } = useDbQuery(async (d) => {
    const [animals, lots, products, events] = await Promise.all([listAnimals(d, farmId), listLots(d, farmId), listProducts(d, farmId), listFarmEvents(d, farmId)]);
    return { animals, lots, products, events };
  }, [farmId]);

  const animals = data?.animals ?? [];
  const pool = kind === "parto" ? animals.filter((a) => a.sex === "hembra" && monthsBetween(a.birthDate, today) >= 15) : animals;
  const chosen = animals.filter((a) => selected.includes(a.id));
  const products = (data?.products ?? []).filter((p) => p.kind === PRODUCT_KIND[kind]);
  const product = products.find((p) => p.id === productId);
  const byHand = !!PRODUCT_KIND[kind] && (productId === OTHER || (!!data && !products.length));
  const day = toDay(date);
  // Only the number is typed: the unit is always the product's own (ml, dosis…), so the inventory takes exactly that.
  // With «ml por dosis» on the product it can also be written in the other unit (ml ↔ dosis) and is converted.
  const units = product ? doseUnits(product.unit, product.mlPerDose) : [];
  const written = doseUnit && units.includes(doseUnit) ? doseUnit : units[0] ?? "ml";
  const doseValue = Number(dose.replace(",", "."));
  const perAnimal = product && dose.trim() ? doseToStock(doseValue, written, product.unit, product.mlPerDose) : undefined;
  const doseText = product && perAnimal !== undefined ? `${num(doseValue)} ${written}` : undefined;
  const containerUnit = !!product && /^(frascos?|bultos?|cajas?|unidad(es)?|tarros?|botellas?|sobres?|bolsas?)$/i.test(product.unit.trim());
  const used = perAnimal !== undefined ? perAnimal * chosen.length : undefined;
  const expired = !!product?.expiresOn && !!day && product.expiresOn < day;
  const lastWeights = useMemo(() => {
    const out = new Map<string, { kg: number; date: string }>();
    for (const a of chosen) {
      const w = weightSummary((data?.events ?? []).filter((e) => e.animalId === a.id));
      if (w.lastKg && w.lastDate) out.set(a.id, { kg: w.lastKg, date: w.lastDate });
    }
    return out;
  }, [chosen, data]);

  const reset = (patch: () => void) => { setError(undefined); patch(); };

  function validateWho(): string | undefined {
    if (!chosen.length) return kind === "parto" ? "Elige la madre." : "Elige al menos un animal.";
    if (kind === "parto" && chosen.length > 1) return "Para un parto elige solo la madre.";
    if (kind === "parto" && !pool.some((a) => a.id === chosen[0]!.id)) return "La madre debe ser una hembra de 15 meses o más.";
    return undefined;
  }

  function validate(): string | undefined {
    if (step === 1) {
      const who = validateWho();
      if (who) return who;
    }
    if (step === 2) {
      if (!day || day > today) return "Revisa la fecha.";
      if (byHand && !other.name.trim()) return "Escribe el nombre del producto.";
      if (byHand && (!other.milk || !other.meat)) return "Escribe los días de retiro de leche y de carne. Si el producto no tiene, pon 0.";
      if (PRODUCT_KIND[kind] && !byHand && !product) return "Elige el producto del inventario.";
      if (product && expired && !expiredOk) return `${product.name} venció el ${shortDate(product.expiresOn!, today)}. Si de verdad lo aplicaste, confírmalo abajo.`;
      if (product && perAnimal === undefined) return `Escribe la dosis: solo el número, en ${written}.`;
      if (PRODUCT_KIND[kind] && product && used !== undefined && used > product.stock) return `No alcanza: hay ${num(product.stock)} ${product.unit} y la dosis total es ${num(used)} ${product.unit}. Revisa la dosis o agrega más en Inventario.`;
      if (kind === "pesaje" && !chosen.some((a) => kg(weights[a.id]) > 0)) return "Escribe al menos un peso.";
      if (kind === "nota" && !notes.trim()) return "Escribe la nota.";
    }
    return undefined;
  }

  async function next() {
    const problem = validate();
    if (problem) return setError(problem);
    if (step === 1 && kind === "parto") {
      // A birth creates the calf: continue in "Nuevo animal" with the mother already chosen.
      return router.replace({ pathname: "/animal/nuevo", params: { farmId, motherId: chosen[0]!.id } });
    }
    if (step < 3) {
      scroll.current?.scrollTo({ y: 0, animated: false });
      // From the corral the animals are already chosen: go straight to the details (unless they do not fit, e.g. a birth).
      if (step === 0 && fromCorral) {
        const whoProblem = validateWho();
        if (!whoProblem) return setStep(2);
      }
      return setStep(step + 1);
    }
    try {
      const n = await recordEvents(db, {
        farmId, type: kind as RecordableType, date: day!, animalIds: chosen.map((a) => a.id),
        productId: product?.id, dose: byHand ? dose.trim() || undefined : doseText, quantityEach: perAnimal,
        product: byHand ? { name: other.name.trim(), withdrawalMilkDays: Number(other.milk) || 0, withdrawalMeatDays: Number(other.meat) || 0 } : undefined,
        weights: Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, kg(v)])),
        weightMethod: weighBy, symptom: kind === "tratamiento" ? symptom : undefined,
        notes: notes.trim() || (product && expired ? `Aplicado vencido (venció el ${product.expiresOn})` : undefined),
        photo: photo ? { uri: photo, note: kind === "nota" ? notes.trim() || undefined : TYPES.find((t) => t.id === kind)?.label } : undefined,
      });
      const single = chosen.length === 1 ? kg(weights[chosen[0]!.id]) : 0;
      setSaved({ n, left: product && used !== undefined ? product.stock - used : undefined, kg: kind === "pesaje" && single > 0 ? single : undefined });
      reload();
    } catch {
      setError("No se pudo guardar. Intenta de nuevo.");
    }
  }

  const typeUi = TYPES.find((t) => t.id === kind)!;
  const labels = ["Qué", "Quién", kind === "pesaje" ? "Cómo pesar" : "Detalles", "Listo"];

  function again() {
    setSaved(undefined); setStep(0); setSelected(animalId ? [animalId] : []); setDose(""); setWeights({}); setGirths({}); setNotes(""); setPhoto(undefined);
    setProductId(undefined); setOther({ name: "", milk: "", meat: "" }); setExpiredOk(false);
  }

  if (saved) {
    const one = chosen.length === 1 ? chosen[0] : undefined;
    return (
      <View style={{ flex: 1 }}>
        <FlowHeader left={<RoundButton icon="x" label="Cerrar" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />} kicker="LISTO" gap={14}>
          <StepDots labels={labels} step={4} />
        </FlowHeader>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 6, paddingBottom: 140, alignItems: "center", gap: 12 }}>
          <Rise index={0}><SavedMark /></Rise>
          <Rise index={1} style={{ alignItems: "center", gap: 8 }}>
            <Txt w="extrabold" size={26}>{saved.kg ? `${num(saved.kg)} kg guardados` : "Guardado"}</Txt>
            <Txt w="bold" size={17} style={{ textAlign: "center" }}>
              {saved.n === 1 ? `${typeUi.label} de ${one?.name ?? "1 animal"}` : `${typeUi.label} de ${saved.n} animales`}
            </Txt>
            <Txt size={15} color={colors.textMuted} style={{ textAlign: "center", lineHeight: 22 }}>
              {`Quedó en ${saved.n === 1 ? "su" : "la"} trazabilidad automáticamente. No tienes que anotarlo otra vez.`}
            </Txt>
          </Rise>
          {product && used !== undefined && saved.left !== undefined ? (
            <Rise index={2} style={{ alignSelf: "stretch" }}>
              <Note icon="box" tone="ok" title={`Inventario: −${num(used)} ${product.unit}`} text={`Quedan ${num(saved.left)} ${product.unit} de ${product.name}.`} />
            </Rise>
          ) : null}
          {one ? (
            <Tap accessibilityRole="link" accessibilityLabel="Ver la ficha" onPress={() => router.replace({ pathname: "/animal/[id]", params: { id: one.id } })} style={{ minHeight: 44, justifyContent: "center" }}>
              <Txt w="bold" size={15} color={colors.link}>Ver la ficha</Txt>
            </Tap>
          ) : null}
        </ScrollView>
        <FlowBar back="Salir" onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))} next="Registrar otro" onNext={again} />
      </View>
    );
  }

  const title = ["¿Qué pasó?", kind === "parto" ? "¿Quién parió?" : "¿A quién?", kind === "pesaje" ? "¿Cómo lo vas a pesar?" : "Detalles", "¿Todo bien?"][step]!;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView ref={scroll} contentContainerStyle={{ paddingBottom: 140 }} keyboardShouldPersistTaps="handled">
        <FlowHeader left={<RoundButton icon="x" label="Cancelar" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />}
          kicker={`REGISTRAR · PASO ${step + 1} DE 4`} gap={14}>
          <StepDots labels={labels} step={step} />
        </FlowHeader>

        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          <Rise key={`t${step}`} index={0}><Txt w="extrabold" size={28} style={{ letterSpacing: -0.56 }}>{title}</Txt></Rise>

          {step === 0 ? (
            <View style={s.grid}>
              {TYPES.map((t, i) => {
                const on = kind === t.id;
                return (
                  <Rise key={t.id} index={i + 1} style={{ width: desktop ? "32.4%" : "48.5%" }}>
                    <Tap accessibilityRole="button" accessibilityLabel={t.label} accessibilityState={{ selected: on }} aria-pressed={on}
                      onPress={() => reset(() => { setKind(t.id); setProductId(undefined); setDose(""); setExpiredOk(false); })}
                      style={[s.tile, on && s.tileOn]}>
                      <View style={[s.tileIcon, { backgroundColor: t.bg }]}><Icon name={t.icon} color={t.fg} size={24} /></View>
                      <Txt w="bold" size={16}>{t.label}</Txt>
                    </Tap>
                  </Rise>
                );
              })}
            </View>
          ) : null}

          {step === 1 ? (
            <>
              <Rise index={1}>
                <ScanCard onFound={(a) => reset(() => setSelected((cur) => kind === "parto" ? [a.id] : cur.includes(a.id) ? cur : [...cur, a.id]))} farmId={farmId} pool={pool} />
              </Rise>
              {kind !== "parto" ? <View style={desktop ? s.cols : s.list}>{(data?.lots ?? []).map((l, i) => {
                const ids = animals.filter((a) => a.lotId === l.id).map((a) => a.id);
                if (!ids.length) return null;
                const all = ids.every((id) => selected.includes(id)) && selected.length === ids.length;
                const name = l.name.split(" · ")[0];
                return (
                  <Rise key={l.id} index={i + 2} style={desktop && s.col}>
                    <Tap accessibilityRole="button" accessibilityLabel={`Todo el ${name} (${ids.length})`} accessibilityState={{ selected: all }} aria-pressed={all}
                      onPress={() => reset(() => setSelected(all ? [] : ids))} style={[s.target, { borderColor: all ? colors.selva : colors.line }]}>
                      <View style={{ flex: 1 }}>
                        <Txt w="bold" size={16}>{`Todo el ${name}`}</Txt>
                        <Txt size={13} color={colors.textMuted}>{plural(ids.length, "animal", "animales")}</Txt>
                      </View>
                      <Radio on={all} />
                    </Tap>
                  </Rise>
                );
              })}</View> : null}
              <View style={s.listHead}>
                <SectionLabel>{kind === "parto" ? "Elige la madre" : "O elige de la lista"}</SectionLabel>
                {kind !== "parto" ? <Tag label={`${chosen.length} ${chosen.length === 1 ? "elegido" : "elegidos"}`} bg={colors.limaSoft} fg={colors.selva} /> : null}
              </View>
              <View style={desktop ? s.cols : s.list}>{pool.map((a, i) => (
                <Rise key={a.id} index={Math.min(i + 4, 10)} style={desktop && s.col}>
                  <AnimalPick a={a} on={selected.includes(a.id)} sub={[a.tagVisual && `#${a.tagVisual}`, a.breed].filter(Boolean).join(" · ")}
                    onPress={() => reset(() => setSelected((cur) => kind === "parto" ? [a.id] : cur.includes(a.id) ? cur.filter((x) => x !== a.id) : [...cur, a.id]))} />
                </Rise>
              ))}</View>
              {kind === "parto" ? <Note icon="heart" tone="ok" title="Luego registras la cría" text="Le pones su arete y queda como hija de la madre, con el parto anotado." /> : null}
            </>
          ) : null}

          {step === 2 && PRODUCT_KIND[kind] ? (
            <>
              {kind === "tratamiento" ? (
                <Rise index={0} style={{ gap: 8 }}>
                  <SectionLabel>¿Por qué lo tratas?</SectionLabel>
                  <View style={s.row} accessibilityRole="radiogroup" accessibilityLabel="Motivo del tratamiento">
                    {SYMPTOMS.map((x) => (
                      <Chip key={x.id} label={x.label} active={symptom === x.id} onPress={() => reset(() => setSymptom(symptom === x.id ? undefined : x.id))} />
                    ))}
                  </View>
                  <Txt size={12} color={colors.textMuted}>Opcional. Si varios animales del mismo lote enferman de lo mismo en una semana, te avisamos.</Txt>
                </Rise>
              ) : null}
              <Rise index={1} style={{ gap: 8 }}>
                {products.length ? (
                  <SelectField label={`${typeUi.label}: producto del inventario`} value={productId ?? ""} placeholder="Toca para elegir"
                    sheetTitle={kind === "vacuna" ? "¿Qué vacuna?" : kind === "desparasitacion" ? "¿Qué desparasitante?" : "¿Qué medicina?"}
                    options={[...products.map((p) => ({
                      id: p.id, label: p.name,
                      sub: [`Hay ${num(p.stock)} ${p.unit}`, p.withdrawalMilkDays || p.withdrawalMeatDays ? `retiro: leche ${p.withdrawalMilkDays} · carne ${p.withdrawalMeatDays} días` : "sin días de retiro", p.expiresOn ? `vence ${shortDate(p.expiresOn, today)}` : ""].filter(Boolean).join(" · "),
                    })), { id: OTHER, label: "No lo tengo en inventario", sub: "Escribes el nombre y los días de retiro" }]}
                    onChange={(id) => reset(() => { setProductId(id); setDose(""); setDoseUnit(undefined); setExpiredOk(false); })} />
                ) : null}
                {!products.length ? <Note icon="box" tone="warn" title="No hay productos de este tipo en el inventario" text="Escríbelo aquí. Si lo agregas en Inventario, la próxima vez se descuenta solo." /> : null}
              </Rise>
              {byHand ? (
                <Rise index={2} style={{ gap: 12 }}>
                  <Field label="Nombre del producto" value={other.name} onChangeText={(t) => reset(() => setOther({ ...other, name: t }))} maxLength={80} placeholder={kind === "vacuna" ? "Ej: Aftosa (brigada)" : "Ej: Oxitetraciclina"} />
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Field label="Retiro leche (días)" value={other.milk} onChangeText={(t) => reset(() => setOther({ ...other, milk: t.replace(/\D/g, "").slice(0, 3) }))} keyboardType="number-pad" placeholder="0" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Field label="Retiro carne (días)" value={other.meat} onChangeText={(t) => reset(() => setOther({ ...other, meat: t.replace(/\D/g, "").slice(0, 3) }))} keyboardType="number-pad" placeholder="0" />
                    </View>
                  </View>
                  <Txt size={12} color={colors.textMuted}>Los días de retiro vienen en la etiqueta del producto. No se descuenta nada del inventario.</Txt>
                  <Field label="Dosis (opcional)" value={dose} onChangeText={(t) => reset(() => setDose(t))} maxLength={40} placeholder="Ej: 2 ml" />
                  <DateField label="Fecha" value={date} onChange={(v) => reset(() => setDate(v))} />
                  {day && (Number(other.milk) || Number(other.meat)) ? <WithdrawalNote day={day} today={today} milk={Number(other.milk) || 0} meat={Number(other.meat) || 0} /> : null}
                </Rise>
              ) : (
              <Rise index={2} style={{ gap: 12 }}>
                <View style={{ gap: 6 }}>
                  <Txt w="semibold" size={14} color={colors.textMuted}>{chosen.length > 1 ? "Dosis por animal" : "Dosis"}</Txt>
                  <View style={[s.doseBox, !product && { opacity: 0.5 }]}>
                    <TextInput maxFontSizeMultiplier={1.2} value={dose} editable={!!product} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.hint}
                      onChangeText={(t) => reset(() => setDose(t.replace(/[^\d,.]/g, "").replace(".", ",")))}
                      accessibilityLabel={`Dosis en ${product ? written : "la unidad del producto"}`}
                      style={[s.doseInput, { fontFamily: fonts.extrabold }, noOutline]} />
                    {units.length > 1 ? (
                      <View style={s.doseSwitch} accessibilityRole="radiogroup" accessibilityLabel="Unidad de la dosis">
                        {units.map((u) => (
                          <Tap key={u} accessibilityRole="radio" accessibilityState={{ selected: u === written }} accessibilityLabel={u} onPress={() => reset(() => setDoseUnit(u))}
                            style={[s.doseOpt, u === written && s.doseOptOn]}>
                            <Txt w="bold" size={15} color={u === written ? colors.onDark : colors.selva}>{u}</Txt>
                          </Tap>
                        ))}
                      </View>
                    ) : <View style={s.doseUnit}><Txt w="bold" size={16} color={colors.selva}>{product?.unit ?? "ml"}</Txt></View>}
                  </View>
                  <Txt size={12} color={colors.textMuted}>{!product ? "Elige primero el producto."
                    : units.length > 1 ? `Escribe solo el número y toca ${units.join(" o ")}. 1 dosis = ${num(product.mlPerDose!)} ml.`
                    : /^(dosis|ml|cc)$/i.test(product.unit.trim()) ? `Escribe solo el número, en ${product.unit}. Para poder escribirla en ${/dosis/i.test(product.unit) ? "ml" : "dosis"}, en Inventario indica cuántos ml es 1 dosis.`
                    : `Escribe solo el número; va en ${product.unit}, la unidad del producto en Inventario.`}</Txt>
                </View>
                {product ? (
                  <View style={s.row} accessibilityLabel="Dosis rápidas">
                    {(/dosis|frasco|unidad|bolo|tableta/i.test(written) ? [1, 2] : [1, 2, 5, 10, 20]).map((n) => (
                      <Chip key={n} label={`${n} ${written}`} active={doseValue === n} onPress={() => reset(() => setDose(String(n)))} />
                    ))}
                  </View>
                ) : null}
                {containerUnit ? <Note icon="alert" tone="warn" title={`Este producto se lleva en ${product!.unit}`} text={`Si lo aplicas en ml, en Inventario cámbialo a ml (por ejemplo, 4 frascos de 500 ml = 2000 ml) y la dosis se descuenta exacta.`} /> : null}
                <DateField label="Fecha" value={date} onChange={(v) => reset(() => setDate(v))} />
              </Rise>
              )}
              {product && expired ? (
                <Rise index={3} style={{ gap: 10 }}>
                  <Note icon="alert" tone="danger" title={`Este producto venció el ${shortDate(product.expiresOn!, today)}`} text="Vencido puede no servir o hacerle daño al animal. Revisa la fecha del frasco y la del registro." />
                  <View style={{ flexDirection: "row" }}><Chip label="Sí, lo apliqué vencido" active={expiredOk} onPress={() => reset(() => setExpiredOk(!expiredOk))} /></View>
                </Rise>
              ) : null}
              {product && day ? <Rise index={3} style={{ gap: 10 }}><ProductNotes product={product} day={day} today={today} used={used} vaccine={kind === "vacuna"} /></Rise> : null}
            </>
          ) : null}

          {step === 2 && kind === "pesaje" ? (
            <>
              <Method index={1} icon="scale" bg={colors.limaSoft} fg={colors.selva} label="Báscula Bluetooth" sub="Exacto · pesas y guardas" soon />
              <Method index={2} icon="camera" bg={colors.warnSoft} fg={colors.warn} label="Foto con IA" sub="Aproximado ± margen de error" soon />
              <Method index={3} icon="ruler" bg={colors.infoSoft} fg={colors.info} label="Con cinta" sub="Mide el pecho detrás de las patas delanteras · ± 10 %"
                on={weighBy === "cinta"} onPress={() => reset(() => { setWeighBy("cinta"); setWeights({}); })} />
              <Method index={4} icon="edit" bg={colors.tierraSoft} fg={colors.tierra} label="Escribir el peso" sub="De otra báscula"
                on={weighBy === "manual"} onPress={() => reset(() => { setWeighBy("manual"); setGirths({}); setWeights({}); })} />
              {weighBy === "cinta" ? (
                <Rise index={5} style={{ gap: 10 }}>
                  <SectionLabel>Perímetro del pecho (cm)</SectionLabel>
                  {chosen.map((a) => (
                    <View key={a.id} style={s.weighRow}>
                      <EarTag code={a.tagVisual} size={34} tone={tagTone(a.sex)} />
                      <View style={{ flex: 1 }}>
                        <Txt w="bold" size={16}>{animalLabel(a)}</Txt>
                        <Txt size={12} color={weights[a.id] ? colors.link : colors.textMuted}>{weights[a.id] ? `≈ ${weights[a.id]} kg estimados` : girths[a.id] ? "Revisa la medida (60 a 260 cm)" : "Escribe la medida"}</Txt>
                      </View>
                      <View style={s.kgBox}>
                        <TextInput maxFontSizeMultiplier={1.2} value={girths[a.id] ?? ""} onChangeText={(t) => reset(() => setGirth(a.id, t))}
                          keyboardType="number-pad" placeholder="0" placeholderTextColor={colors.hint} accessibilityLabel={`Perímetro del pecho de ${a.name ?? a.tagVisual} en centímetros`}
                          style={[s.kgInput, { fontFamily: fonts.extrabold }, noOutline]} />
                        <Txt w="bold" size={14} color={colors.textMuted}>cm</Txt>
                      </View>
                    </View>
                  ))}
                  <Txt size={12} color={colors.textMuted}>Pasa la cinta alrededor del pecho, justo detrás de las patas delanteras, con el animal parado derecho. Es un cálculo aproximado.</Txt>
                </Rise>
              ) : chosen.length === 1 ? (
                <SingleWeight a={chosen[0]!} value={weights[chosen[0]!.id] ?? ""} last={lastWeights.get(chosen[0]!.id)} today={today}
                  onChange={(t) => reset(() => setWeights((w) => ({ ...w, [chosen[0]!.id]: t })))} />
              ) : (
                <Rise index={4} style={{ gap: 10 }}>
                  <View style={s.listHead}>
                    <SectionLabel>Peso de cada uno</SectionLabel>
                    <Tag label="Vacíos no se guardan" bg={colors.sand} fg={colors.textMuted} />
                  </View>
                  {chosen.map((a) => {
                    const lw = lastWeights.get(a.id);
                    return (
                      <View key={a.id} style={s.weighRow}>
                        <EarTag code={a.tagVisual} size={34} tone={tagTone(a.sex)} />
                        <View style={{ flex: 1 }}>
                          <Txt w="bold" size={16}>{animalLabel(a)}</Txt>
                          <Txt size={12} color={colors.textMuted}>{lw ? `Último ${num(lw.kg)} kg · ${shortDate(lw.date, today)}` : "Sin pesajes"}</Txt>
                        </View>
                        <View style={s.kgBox}>
                          <TextInput maxFontSizeMultiplier={1.2} value={weights[a.id] ?? ""} onChangeText={(t) => reset(() => setWeights((w) => ({ ...w, [a.id]: t.replace(/[^\d.,]/g, "") })))}
                            keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.hint} accessibilityLabel={`Peso de ${a.name ?? a.tagVisual} en kilos`}
                            style={[s.kgInput, { fontFamily: fonts.extrabold }, noOutline]} />
                          <Txt w="bold" size={14} color={colors.textMuted}>kg</Txt>
                        </View>
                      </View>
                    );
                  })}
                </Rise>
              )}
              <Rise index={5}><DateField label="Fecha" value={date} onChange={(v) => reset(() => setDate(v))} /></Rise>
            </>
          ) : null}

          {step === 2 && kind === "nota" ? (
            <Rise index={1} style={{ gap: 12 }}>
              <Field label="Nota" value={notes} onChangeText={(t) => reset(() => setNotes(t))} placeholder="Ej: cojea de la pata trasera" multiline
                style={[{ minHeight: 110, paddingTop: 16, borderRadius: 24, textAlignVertical: "top" }, noOutline]} />
              <DateField label="Fecha" value={date} onChange={(v) => reset(() => setDate(v))} />
            </Rise>
          ) : null}

          {step === 2 ? (
            <Rise index={6} style={{ gap: 8 }}>
              <SectionLabel>Foto (opcional)</SectionLabel>
              {photo ? (
                <View style={s.photoBox}>
                  <ZoomImage uri={photo} style={s.photo} caption="Foto del registro" />
                  <View style={{ flex: 1, gap: 8 }}>
                    <Txt w="bold" size={14}>Queda en Fotos documentales</Txt>
                    <Tap accessibilityRole="button" accessibilityLabel="Quitar foto" onPress={() => setPhoto(undefined)} style={s.photoLink}>
                      <Txt w="bold" size={14} color={colors.danger}>Quitar</Txt>
                    </Tap>
                  </View>
                </View>
              ) : (
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Tap accessibilityRole="button" accessibilityLabel="Tomar foto" onPress={async () => setPhoto((await pickPhoto("camera")) ?? photo)} style={s.photoBtn}>
                    <Icon name="camera" color={colors.selva} size={18} />
                    <Txt w="bold" size={14} color={colors.selva}>Cámara</Txt>
                  </Tap>
                  <Tap accessibilityRole="button" accessibilityLabel="Elegir foto de la galería" onPress={async () => setPhoto((await pickPhoto("library")) ?? photo)} style={s.photoBtn}>
                    <Icon name="image" color={colors.selva} size={18} />
                    <Txt w="bold" size={14} color={colors.selva}>Galería</Txt>
                  </Tap>
                </View>
              )}
            </Rise>
          ) : null}

          {step === 3 ? (
            <>
              <Rise index={1} style={s.summary}>
                {summary().map(([k, v], i, arr) => (
                  <View key={k} style={[s.sum, i < arr.length - 1 && { borderBottomWidth: 1, borderBottomColor: HAIR }]}>
                    <Txt size={15} color={colors.textMuted}>{k}</Txt>
                    <Txt w="bold" size={15} style={{ flexShrink: 1, textAlign: "right" }}>{v}</Txt>
                  </View>
                ))}
              </Rise>
              {product && day ? <Rise index={2} style={{ gap: 10 }}><ProductNotes product={product} day={day} today={today} used={used} vaccine={kind === "vacuna"} /></Rise> : null}
              <Txt size={13} color={colors.textMuted} style={{ textAlign: "center" }}>Se guarda en el teléfono y se sube cuando haya señal.</Txt>
            </>
          ) : null}

          {error ? <Note icon="alert" tone="danger" title={error} /> : null}
        </View>
      </ScrollView>

      <FlowBar back={step ? "Atrás" : "Cancelar"} onBack={() => (step ? reset(() => setStep(step === 2 && fromCorral && !validateWho() ? 0 : step - 1)) : router.canGoBack() ? router.back() : router.replace("/"))}
        next={step === 3 ? "Guardar registro" : step === 1 && kind === "parto" ? "Registrar la cría" : "Siguiente"} onNext={next} />
    </KeyboardAvoidingView>
  );

  function summary(): [string, string][] {
    const who = chosen.length === 1 ? `${chosen[0]!.name ?? ""} #${chosen[0]!.tagVisual ?? ""}` : `${chosen.length} animales`;
    const rows: [string, string][] = [["Qué", typeUi.label], ["A quién", who]];
    if (kind === "tratamiento" && symptom) rows.push(["Motivo", symptomLabel(symptom)!]);
    if (product) rows.push(["Producto", `${product.name} · ${doseText ?? ""}${chosen.length > 1 ? " c/u" : ""}`]);
    if (byHand) rows.push(["Producto", [other.name.trim(), dose.trim()].filter(Boolean).join(" · ")], ["Retiro", `leche ${Number(other.milk) || 0} · carne ${Number(other.meat) || 0} días`]);
    if (product && expired) rows.push(["Ojo", "Producto vencido"]);
    if (kind === "pesaje") {
      const n = chosen.filter((a) => kg(weights[a.id]) > 0).length;
      if (chosen.length === 1 && n) rows.push(["Peso", `${num(kg(weights[chosen[0]!.id]))} kg · ${weighBy === "cinta" ? "estimado con cinta" : "escrito a mano"}`]);
      else rows.push(["Pesajes", `${n} de ${chosen.length} con peso`]);
    }
    if (kind === "nota") rows.push(["Nota", notes.trim()]);
    rows.push(["Foto", photo ? "Sí, como evidencia" : "Sin foto"]);
    rows.push(["Fecha", day ? `${day === today ? "Hoy, " : ""}${shortDate(day, today)}` : "—"]);
    return rows;
  }
}

function Radio({ on }: { on: boolean }) {
  return <View style={[s.radio, on && { borderColor: colors.selva }]}>{on ? <View style={s.radioDot} /> : null}</View>;
}

/** "Leer el arete" card: opens a field where a Bluetooth reader (or the keyboard) adds the animal. */
function ScanCard({ farmId, pool, onFound }: { farmId: string; pool: Animal[]; onFound: (a: Animal) => void }) {
  const db = useSQLiteContext();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  async function read() {
    const c = code.trim();
    if (!c) return;
    const a = await findByTag(db, farmId, c);
    setCode("");
    input.current?.focus();
    if (!a || a.status !== "activo" || !pool.some((p) => p.id === a.id)) return setMsg({ ok: false, text: `No hay un animal que sirva con “${c}”` });
    onFound(a);
    setMsg({ ok: true, text: `Elegido: ${animalLabel(a)}` });
  }
  return (
    <View style={s.scanCard}>
      <Tap accessibilityRole="button" accessibilityLabel="Leer el arete" onPress={() => { setOpen(!open); setMsg(undefined); setTimeout(() => input.current?.focus(), 60); }}
        style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={s.scanIc}><Icon name="scan" color={colors.selva} size={26} /></View>
        <View style={{ flex: 1 }}>
          <Txt w="extrabold" size={18} color={colors.onDark}>Leer el arete</Txt>
          <Txt size={13} color={colors.onDarkMuted}>Lo más rápido en el corral</Txt>
        </View>
        <Icon name={open ? "up" : "down"} color={colors.onDarkMuted} size={20} />
      </Tap>
      {open ? (
        <View style={{ gap: 8 }}>
          <View style={s.scanField}>
            <TextInput maxFontSizeMultiplier={1.2} ref={input} value={code} onChangeText={(t) => { setMsg(undefined); setCode(t); }} onSubmitEditing={read} blurOnSubmit={false}
              placeholder="Arete o chip" placeholderTextColor={colors.hint} autoCapitalize="characters" returnKeyType="search" accessibilityLabel="Número del arete o del chip"
              style={[{ flex: 1, minWidth: 0, width: 10, minHeight: 52, fontFamily: fonts.extrabold, fontSize: 20, color: colors.text }, noOutline]} />
            <Tap accessibilityRole="button" accessibilityLabel="Elegir por arete" onPress={read} disabled={!code.trim()} style={s.scanGo}>
              <Icon name="check" color={colors.onDark} size={20} width={2.6} />
            </Tap>
          </View>
          {msg ? <Txt w="bold" size={13} color={msg.ok ? colors.lima : colors.signal}>{msg.text}</Txt> : null}
        </View>
      ) : null}
    </View>
  );
}

function Method({ icon, bg, fg, label, sub, soon, on, index, onPress }: { icon: IconName; bg: string; fg: string; label: string; sub: string; soon?: boolean; on?: boolean; index: number; onPress?: () => void }) {
  return (
    <Rise index={index}>
      <Tap accessibilityRole={onPress ? "radio" : undefined} accessibilityState={{ selected: !!on }} disabled={!onPress} onPress={onPress}
        accessibilityLabel={`${label}${soon ? ", pronto" : ""}`} style={[s.method, on && s.methodOn, soon && { opacity: 0.72 }]}>
        <View style={[s.methodIc, { backgroundColor: bg }]}><Icon name={icon} color={fg} size={24} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt w="extrabold" size={17}>{label}</Txt>
          <Txt size={13} color={colors.textMuted}>{sub}</Txt>
        </View>
        {soon ? <Tag label="Pronto" bg={colors.sand} fg={colors.textMuted} /> : on ? <Icon name="check" color={colors.selva} size={22} width={2.6} /> : null}
      </Tap>
    </Rise>
  );
}

/** One animal: the scale-style ring (PesoBascula.dc) fed by the typed weight, last weighing and the gain. */
function SingleWeight({ a, value, last, today, onChange }: { a: Animal; value: string; last?: { kg: number; date: string }; today: string; onChange: (t: string) => void }) {
  const w = kg(value);
  const r = 66, len = 2 * Math.PI * r;
  const ring = w > 0 ? colors.link : colors.warn;
  const gain = w > 0 && last ? w - last.kg : undefined;
  return (
    <Rise index={4} style={{ gap: 12 }}>
      <View style={{ alignItems: "center" }}>
        <Svg width={200} height={200} viewBox="0 0 160 160">
          <Circle cx={80} cy={80} r={r} fill="none" stroke={HAIR} strokeWidth={10} />
          <Circle cx={80} cy={80} r={r} fill="none" stroke={ring} strokeWidth={10} strokeLinecap="round" strokeDasharray={`${w > 0 ? len : len * 0.08} ${len}`} transform="rotate(-90 80 80)" />
          <Circle cx={80} cy={14} r={6} fill={ring} />
          <SvgText x={80} y={88} textAnchor="middle" fontFamily={fonts.extrabold} fontSize={w >= 1000 ? 36 : 44} fontWeight="800" fill={colors.text}>{w > 0 ? num(w) : "—"}</SvgText>
          <SvgText x={80} y={110} textAnchor="middle" fontFamily={fonts.semibold} fontSize={14} fontWeight="600" fill={colors.textMuted}>kilogramos</SvgText>
        </Svg>
      </View>
      <View style={s.bigKg}>
        <TextInput maxFontSizeMultiplier={1.2} value={value} onChangeText={(t) => onChange(t.replace(/[^\d.,]/g, ""))} keyboardType="decimal-pad" placeholder="Peso" placeholderTextColor={colors.hint}
          accessibilityLabel={`Peso de ${a.name ?? a.tagVisual} en kilos`} style={[{ flex: 1, minWidth: 0, fontFamily: fonts.extrabold, fontSize: 22, color: colors.text, minHeight: 54 }, noOutline]} />
        <Txt w="bold" size={15} color={colors.textMuted}>kg</Txt>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={s.mini}>
          <Txt size={12} color={colors.textMuted}>Último pesaje</Txt>
          <Txt w="extrabold" size={18}>{last ? `${num(last.kg)} kg` : "—"}</Txt>
          <Txt size={11} color={colors.textMuted}>{last ? shortDate(last.date, today) : "Sin pesajes"}</Txt>
        </View>
        <View style={s.mini}>
          <Txt size={12} color={colors.textMuted}>Ganancia</Txt>
          <Txt w="extrabold" size={18} color={gain === undefined ? colors.text : gain >= 0 ? colors.link : colors.danger}>{gain === undefined ? "…" : `${gain >= 0 ? "+" : "−"}${num(Math.abs(gain))} kg`}</Txt>
          <Txt size={11} color={colors.textMuted}>desde el último</Txt>
        </View>
      </View>
    </Rise>
  );
}

/** Tinted note row (Evento.dc "notes"): yellow for waiting days, green for inventory, red for problems. */
function Note({ icon, title, text, tone }: { icon: IconName; title: string; text?: string; tone: "ok" | "warn" | "danger" }) {
  const pal = { ok: [colors.limaSoft, colors.selva, colors.selva], warn: [colors.warnSoft, colors.amberText, colors.signalText], danger: [colors.dangerSoft, colors.danger, colors.urgentText] }[tone];
  return (
    <View style={[s.note, { backgroundColor: pal[0] }]}>
      <Icon name={icon} color={pal[1]} size={20} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt w="bold" size={14} color={pal[2]} style={{ lineHeight: 19 }}>{title}</Txt>
        {text ? <Txt w="medium" size={13} color={pal[2]} style={{ lineHeight: 18 }}>{text}</Txt> : null}
      </View>
    </View>
  );
}

function WithdrawalNote({ day, today, milk, meat }: { day: string; today: string; milk: number; meat: number }) {
  return (
    <Note icon="retiro" tone="warn" title="Días de retiro calculados solos"
      text={[milk && `Leche: hasta el ${shortDate(addDays(day, milk), today)}`, meat && `Carne: hasta el ${shortDate(addDays(day, meat), today)}`].filter(Boolean).join(" · ")} />
  );
}

function ProductNotes({ product, day, today, used, vaccine }: { product: Product; day: string; today: string; used?: number; vaccine?: boolean }) {
  const w = withdrawalPreview(day, product);
  const left = used !== undefined ? product.stock - used : undefined;
  return (
    <>
      {vaccine ? <Note icon="calendar" tone="ok" title={`Próxima dosis: ${shortDate(addDays(day, REVACCINATE_DAYS), today)}`} text="Aparece en la agenda para que no se pase." /> : null}
      {w.milkUntil || w.meatUntil ? (
        <Note icon="retiro" tone="warn" title="Días de retiro calculados solos"
          text={[w.milkUntil && `Leche: hasta el ${shortDate(w.milkUntil, today)}`, w.meatUntil && `Carne: hasta el ${shortDate(w.meatUntil, today)}`].filter(Boolean).join(" · ")} />
      ) : <Note icon="check" tone="ok" title="Sin días de retiro" text="Este producto no restringe la leche ni la carne." />}
      {used !== undefined ? (
        left !== undefined && left < 0
          ? <Note icon="box" tone="danger" title={`No alcanza: hay ${num(product.stock)} ${product.unit}`} text={`Se necesitan ${num(used)} ${product.unit}. Revisa la dosis o agrega más en Inventario.`} />
          : <Note icon="box" tone="ok" title={`Se descuentan ${num(used)} ${product.unit} del inventario`} text={`Quedan ${num(left!)} ${product.unit}.`} />
      ) : null}
    </>
  );
}

function AnimalPick({ a, on, sub, onPress }: { a: Animal; on: boolean; sub: string; onPress: () => void }) {
  return (
    <Tap accessibilityRole="checkbox" aria-checked={on} accessibilityState={{ checked: on }} accessibilityLabel={`${a.name ?? ""} ${a.tagVisual ?? ""}`} onPress={onPress}
      style={[s.pick, { borderColor: on ? colors.selva : "transparent" }]}>
      <EarTag code={a.tagVisual} size={34} tone={tagTone(a.sex)} />
      <View style={{ flex: 1 }}>
        <Txt w="bold" size={16}>{animalLabel(a)}</Txt>
        <Txt size={12} color={colors.textMuted}>{sub}</Txt>
      </View>
      <View style={[s.check, on && { borderColor: colors.selva, backgroundColor: colors.selva }]}>{on ? <Icon name="check" color={colors.onDark} size={14} width={3} /> : null}</View>
    </Tap>
  );
}

/** Kilos typed with comma or dot ("300,5"); 0 when empty or not a number. */
const kg = (v?: string) => Number((v ?? "").replace(",", ".")) || 0;

const s = StyleSheet.create({
  list: { gap: 14 },
  // On the computer the animals go three to a row instead of one long list.
  cols: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  col: { width: "32.4%" },
  doseBox: { flexDirection: "row", alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: radius.md, borderWidth: 2, borderColor: colors.line, paddingLeft: 16, overflow: "hidden" },
  doseInput: { flex: 1, fontSize: 24, color: colors.text, paddingVertical: 12, minWidth: 0 },
  doseSwitch: { flexDirection: "row", gap: 4, padding: 4, alignSelf: "stretch", alignItems: "center", backgroundColor: colors.limaSoft },
  doseOpt: { paddingHorizontal: 12, minHeight: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  doseOptOn: { backgroundColor: colors.selva },
  doseUnit: { alignSelf: "stretch", justifyContent: "center", paddingHorizontal: 18, backgroundColor: colors.limaSoft },
  photoBox: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: radius.md, backgroundColor: colors.card },
  photo: { width: 88, height: 66, borderRadius: radius.sm, backgroundColor: colors.sand },
  photoLink: { minHeight: 36, justifyContent: "center", alignSelf: "flex-start" },
  photoBtn: { flex: 1, minHeight: 48, borderRadius: 24, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.ring, backgroundColor: colors.card, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  steps: { flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 8, marginBottom: 4 },
  stepLine: { position: "absolute", left: 50, right: 50, top: 20, borderTopWidth: 2, borderStyle: "dashed", borderColor: "rgba(174,213,129,0.6)" },
  nodeHalo: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", marginTop: -5, marginBottom: -5 },
  node: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  nodeNow: { backgroundColor: colors.lima },
  nodeDone: { backgroundColor: colors.onDark },
  nodeIdle: { backgroundColor: colors.selva, borderWidth: 2, borderColor: "rgba(174,213,129,0.6)" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 },
  tile: { height: 112, borderRadius: radius.lg, padding: 14, justifyContent: "space-between", backgroundColor: colors.card, borderWidth: 2, borderColor: "transparent", ...shadow },
  tileOn: { borderColor: colors.selva, shadowOpacity: 0.15, shadowRadius: 22 },
  tileIcon: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  scanCard: { padding: 18, borderRadius: radius.lg, backgroundColor: colors.selva, gap: 14 },
  scanIc: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.lima, alignItems: "center", justifyContent: "center" },
  scanField: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.card, borderRadius: radius.xl, paddingLeft: 18, paddingRight: 6 },
  scanGo: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.selva, alignItems: "center", justifyContent: "center" },
  target: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingHorizontal: 16, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 2 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.control, alignItems: "center", justifyContent: "center" },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.selva },
  listHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 },
  pick: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 62, paddingVertical: 6, paddingLeft: 10, paddingRight: 14, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 2, ...shadow },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.control, alignItems: "center", justifyContent: "center" },
  method: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 2, borderColor: "transparent", ...shadow },
  methodOn: { borderColor: colors.selva },
  methodIc: { width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" },
  bigKg: { flexDirection: "row", alignItems: "center", gap: 6, height: 58, paddingHorizontal: 20, borderRadius: 29, backgroundColor: colors.card, borderWidth: 2, borderColor: colors.selva },
  mini: { flex: 1, backgroundColor: colors.card, borderRadius: radius.md, padding: 12, ...shadow },
  weighRow: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, paddingVertical: 8, paddingLeft: 10, paddingRight: 8, ...shadow },
  kgBox: { flexDirection: "row", alignItems: "center", gap: 4, width: 112, height: 50, borderRadius: 25, paddingHorizontal: 14, borderWidth: 2, borderColor: colors.selva, backgroundColor: colors.card },
  kgInput: { flex: 1, minWidth: 0, fontSize: 20, color: colors.text, textAlign: "right", minHeight: 44 },
  summary: { backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 4, ...shadow },
  sum: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 14 },
  note: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: radius.md },
});

export default function Screen() {
  return <RequireWrite table="events"><RegistrarEventoScreen /></RequireWrite>;
}
