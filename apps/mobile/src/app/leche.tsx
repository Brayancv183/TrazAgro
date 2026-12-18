import { useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { animalLabel,
  addDays, colors, fonts, milkByDay, money, num, reproStatus, shadow, shortDate, todayDay, type MilkRecord, radius } from "@trazagro/shared";
import { createMovement, deleteMilk, getPref, listAnimals, listFarmEvents, listMilk, listMovements, recordMilk, setPref, updateMilk } from "../db/repo";
import { useFarm, useFarmId } from "../lib/farm";
import { useDbQuery } from "../lib/useDb";
import { DateField, splitDay, toDay } from "../ui/DateField";
import { Banner, Button, Chip, EarTag, Empty, Field, GreenHeader, Sheet, Txt, tagTone } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { Rise, Tap } from "../ui/motion";
import { Bar, HeaderAction, noOutline, Segmented, SectionLabel } from "../ui/campo/parts";
import { OfferNudge } from "../ui/OfferNudge";

const SESSION: Record<MilkRecord["session"], string> = { manana: "Mañana", tarde: "Tarde", dia: "Todo el día" };
const liters = (t?: string) => Math.max(0, Number((t ?? "").replace(",", ".")) || 0);
/** Liters input: digits and one decimal comma only. */
const clean = (t: string) => t.replace(/[^\d,.]/g, "").replace(".", ",");

/**
 * Daily milk (same visual language as Pesajes/Salud): liters today, 14-day bars, per-cow average, the milking form
 * and the recent records, which can be corrected or deleted. Opened from a cow's ficha (`?animalId=`) it lists that cow's records.
 */
export default function LecheScreen() {
  const db = useSQLiteContext();
  const farmId = useFarmId();
  const { can } = useFarm();
  const canEdit = can("milk");
  const canMoney = can("movements");
  const [selling, setSelling] = useState(false);
  const [sellLiters, setSellLiters] = useState("");
  const [sellPrice, setSellPrice] = useState("");
  const [sellAuto, setSellAuto] = useState(false);
  const today = todayDay();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"vaca" | "tanque">("vaca");
  const [session, setSession] = useState<MilkRecord["session"]>("dia");
  const [date, setDate] = useState(splitDay(today));
  const [perCow, setPerCow] = useState<Record<string, string>>({});
  const [tank, setTank] = useState("");
  const [saved, setSaved] = useState<string>();
  const { animalId } = useLocalSearchParams<{ animalId?: string }>();
  const [showAll, setShowAll] = useState(false);
  const [fixing, setFixing] = useState<MilkRecord>();
  const [fixLiters, setFixLiters] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { data, reload } = useDbQuery(async (d) => {
    const [animals, events, milk, movements, price, auto] = await Promise.all([
      listAnimals(d, farmId), listFarmEvents(d, farmId), listMilk(d, farmId, addDays(today, -30)), listMovements(d, farmId),
      getPref(d, `milkPrice:${farmId}`), getPref(d, `milkAuto:${farmId}`),
    ]);
    // Liters already sold in the last 30 days (manual or automatic sales say "N L" in their description).
    const sold = movements.filter((m) => m.kind === "ingreso" && m.category === "Venta de leche" && m.date >= addDays(today, -30))
      .reduce((n, m) => n + (Number((/([\d.,]+) L/.exec(m.description)?.[1] ?? "0").replace(/\./g, "").replace(",", ".")) || 0), 0);
    const sale = { price: Number(price ?? 0) || 0, auto: auto === "1" && Number(price ?? 0) > 0, sold };
    // Cows in milk: have calved at least once and are not dried off for the next calving.
    const cows = animals.filter((a) => {
      if (a.sex !== "hembra") return false;
      const ev = events.filter((e) => e.animalId === a.id);
      if (!ev.some((e) => e.type === "parto")) return false;
      const r = reproStatus(ev, today);
      return !(r.state === "prenada" && r.dried);
    });
    return { cows, milk, animals, sale };
  }, [farmId]);

  const days = milkByDay(data?.milk ?? [], addDays(today, -13), today);
  const max = Math.max(1, ...days.map((d) => d.liters));
  const week = days.slice(-7);
  const weekAvg = week.reduce((n, d) => n + d.liters, 0) / 7;
  // Liters this week against the week before: a real drop is what the sal mineralizada suggestion talks about.
  const prevWeek = days.slice(0, 7).reduce((n, d) => n + d.liters, 0);
  const drop = prevWeek > 0 ? Math.round((1 - (weekAvg * 7) / prevWeek) * 100) : 0;
  const todayL = days[days.length - 1]?.liters ?? 0;
  const perCowAvg = (id: string) => {
    const recs = (data?.milk ?? []).filter((m) => m.animalId === id && m.date > addDays(today, -7));
    const n = new Set(recs.map((m) => m.date)).size;
    return n ? recs.reduce((s, m) => s + m.liters, 0) / n : undefined;
  };
  const cows = (data?.cows ?? []).map((c) => ({ c, avg: perCowAvg(c.id) })).sort((x, y) => (y.avg ?? -1) - (x.avg ?? -1));
  const topAvg = Math.max(1, ...cows.map((x) => x.avg ?? 0));
  const total = mode === "vaca" ? Object.values(perCow).reduce((n, v) => n + liters(v), 0) : liters(tank);
  const day = toDay(date);
  const nameOf = (id?: string) => {
    const a = id ? data?.animals.find((x) => x.id === id) : undefined;
    return a ? animalLabel(a) : id ? "Vaca" : "Tanque";
  };
  const focus = animalId ? data?.animals.find((a) => a.id === animalId) : undefined;
  const records = (data?.milk ?? []).filter((m) => !animalId || m.animalId === animalId);
  const shown = showAll ? records : records.slice(0, 8);

  // What can be sold: liters produced in the last 30 days minus what was already sold in that time.
  const produced30 = (data?.milk ?? []).reduce((n, m) => n + m.liters, 0);
  const available = Math.max(0, Math.round(produced30 - (data?.sale.sold ?? 0)));
  const noMilk = !data?.cows.length && !produced30;

  async function openSell() {
    // Suggest the last 7 days of milk (never more than what is left to sell) and the last price per liter.
    setSellLiters(String(Math.min(Math.round(week.reduce((n, d) => n + d.liters, 0)), available)));
    setSellPrice(data?.sale.price ? String(data.sale.price) : "");
    setSellAuto(!!data?.sale.auto);
    setSaved(undefined);
    setSelling(true);
  }

  const sellL = liters(sellLiters);
  const sellP = Number(sellPrice.replace(/\D/g, "")) || 0;
  const tooMuch = sellL > available;

  async function saveSale() {
    if (sellAuto) {
      // Automatic mode: only the price is saved; every milking adds its income.
      if (!(sellP > 0)) return;
      await setPref(db, `milkPrice:${farmId}`, String(sellP));
      await setPref(db, `milkAuto:${farmId}`, "1");
      setSelling(false);
      setSaved(`Listo: cada ordeño suma su venta a ${money(sellP)}/L en Costos`);
      return reload();
    }
    if (!(sellL > 0 && sellP > 0) || tooMuch) return;
    const amount = Math.round(sellL * sellP);
    await createMovement(db, { farmId, kind: "ingreso", category: "Venta de leche", amount, date: today, description: `Venta de ${num(sellL)} L a ${money(sellP)}/L` });
    await setPref(db, `milkPrice:${farmId}`, String(sellP));
    await setPref(db, `milkAuto:${farmId}`, "0");
    setSelling(false);
    setSaved(`Venta anotada en Costos: ${money(amount)}`);
    reload();
  }

  function openFix(m: MilkRecord) {
    setFixing(m);
    setFixLiters(num(m.liters).replace(".", ","));
    setConfirmDelete(false);
  }

  async function saveFix() {
    if (!fixing || !(liters(fixLiters) > 0)) return;
    await updateMilk(db, fixing, liters(fixLiters));
    setSaved(`Corregido: ${num(liters(fixLiters))} L del ${shortDate(fixing.date, today)}`);
    setFixing(undefined);
    reload();
  }

  async function removeFix() {
    if (!fixing) return;
    if (!confirmDelete) return setConfirmDelete(true);
    await deleteMilk(db, fixing);
    setSaved(`Borrado el registro del ${shortDate(fixing.date, today)}`);
    setFixing(undefined);
    reload();
  }

  async function save() {
    if (!day || day > today || !(total > 0)) return;
    const entries = mode === "vaca" ? (data?.cows ?? []).map((c) => ({ animalId: c.id, liters: liters(perCow[c.id]) })) : [{ liters: liters(tank) }];
    await recordMilk(db, farmId, day, session, entries);
    if (data?.sale.auto) {
      const amount = Math.round(total * data.sale.price);
      await createMovement(db, { farmId, kind: "ingreso", category: "Venta de leche", amount, date: day, description: `Leche del ${shortDate(day)}: ${num(total)} L a ${money(data.sale.price)}/L` });
      setSaved(`Guardados ${num(total)} litros · ${money(amount)} sumados en Costos`);
    } else setSaved(`Guardados ${num(total)} litros del ${shortDate(day, today)}`);
    setPerCow({});
    setTank("");
    setDate(splitDay(today));
    setOpen(false);
    reload();
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        <GreenHeader back kicker="PRODUCCIÓN DE LECHE" title={`${num(todayL)} L`} accent="hoy" waveHeight={40}
          right={canEdit ? <HeaderAction label="Anotar" accessibilityLabel="Anotar ordeño" onPress={() => { setSaved(undefined); setOpen(true); }} /> : undefined}>
          <Txt w="semibold" size={14} color={colors.onDarkMuted}>{`Promedio de la semana: ${num(weekAvg)} L/día`}</Txt>
        </GreenHeader>

        <View style={s.main}>
          <OfferNudge offer="of-sal" fact={drop >= 5 ? `La leche bajó ${drop} % esta semana frente a la anterior` : undefined} />
          {saved ? <Banner icon="check" tone="ok" title={saved} /> : null}
          {canMoney ? (
            <Tap accessibilityRole="button" accessibilityLabel="Anotar venta de leche en Costos" onPress={openSell} style={s.sell}>
              <View style={s.sellIcon}><Icon name="money" color={colors.selva} size={20} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt w="bold" size={15}>{data?.sale.auto ? `Venta automática: ${money(data.sale.price)}/L` : "Venta de leche"}</Txt>
                <Txt size={12} color={colors.textMuted}>{data?.sale.auto ? "Cada ordeño suma su ingreso en Costos · toca para cambiar" : "Pon el precio una vez y cada ordeño se anota solo, o anota una venta"}</Txt>
              </View>
              <Icon name="chevron" color={colors.textMuted} size={18} />
            </Tap>
          ) : null}

          <Rise index={0} style={{ flexDirection: "row", gap: 10 }}>
            <View style={[s.stat, { backgroundColor: colors.selva }]}>
              <Txt w="extrabold" size={24} color={colors.onDark}>{num(todayL)}</Txt>
              <Txt w="bold" size={12} color={colors.onDarkMuted}>litros hoy</Txt>
            </View>
            <View style={[s.stat, { backgroundColor: colors.card }, shadow]}>
              <Txt w="extrabold" size={24}>{num(weekAvg)}</Txt>
              <Txt w="bold" size={12} color={colors.textMuted}>L/día · semana</Txt>
            </View>
            <View style={[s.stat, { backgroundColor: colors.tierraSoft }]}>
              <Txt w="extrabold" size={24} color={colors.tierraDeep}>{data?.cows.length ?? 0}</Txt>
              <Txt w="bold" size={12} color={colors.tierraDeep}>vacas en ordeño</Txt>
            </View>
          </Rise>

          <Rise index={1} style={s.card}>
            <Txt w="bold" size={13} color={colors.textMuted}>Últimos 14 días</Txt>
            <View style={s.chart} accessibilityLabel={`Litros por día, máximo ${num(max)}`}>
              {days.map((d) => (
                <View key={d.date} style={s.barCol}>
                  <View style={[s.bar, { height: Math.max(4, (d.liters / max) * 110), backgroundColor: d.date === today ? colors.link : d.liters ? colors.onDarkMuted : colors.sand }]} />
                  <Txt w="semibold" size={10} color={d.date === today ? colors.text : colors.textMuted}>{Number(d.date.slice(8))}</Txt>
                </View>
              ))}
            </View>
          </Rise>

          <Rise index={2} style={{ gap: 10 }}>
            <SectionLabel>Por vaca · promedio 7 días</SectionLabel>
            {data && !cows.length ? <Empty title="Sin vacas en ordeño" text="Las vacas aparecen aquí después de su primer parto." /> : null}
            {cows.length ? (
              <View style={[s.card, { paddingVertical: 4, gap: 0 }]}>
                {cows.map(({ c, avg }, i) => (
                  <View key={c.id} style={[s.row, i < cows.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.divider }]}>
                    <EarTag code={c.tagVisual} size={30} tone={tagTone(c.sex)} />
                    <View style={{ flex: 1, gap: 6 }}>
                      <Txt w="bold" size={15}>{animalLabel(c)}</Txt>
                      <Bar pct={avg ? (avg / topAvg) * 100 : 0} color={colors.pasto} track={colors.greenSoft} height={6} />
                    </View>
                    <Txt w="extrabold" size={17} style={{ minWidth: 62, textAlign: "right" }}>{avg !== undefined ? `${num(avg)} L` : "—"}</Txt>
                  </View>
                ))}
              </View>
            ) : null}
          </Rise>

          <Rise index={3} style={{ gap: 10 }}>
            <SectionLabel>{focus ? `Registros de ${animalLabel(focus)}` : "Registros recientes · 30 días"}</SectionLabel>
            {data && !records.length ? <Empty title="Sin registros" text={focus ? "Esta vaca no tiene ordeños anotados en los últimos 30 días." : "Toca Anotar para guardar el primer ordeño."} /> : null}
            {records.length ? (
              <View style={[s.card, { paddingVertical: 4, gap: 0 }]}>
                {shown.map((m, i) => (
                  <Tap key={m.id} accessibilityRole={canEdit ? "button" : "text"} disabled={!canEdit}
                    accessibilityLabel={`${shortDate(m.date, today)}, ${SESSION[m.session]}, ${nameOf(m.animalId)}, ${num(m.liters)} litros${canEdit ? ". Toca para corregir" : ""}`}
                    onPress={() => openFix(m)} style={[s.row, i < shown.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.divider }]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt w="bold" size={15} numberOfLines={1}>{nameOf(m.animalId)}</Txt>
                      <Txt size={12} color={colors.textMuted}>{`${shortDate(m.date, today)} · ${SESSION[m.session]}${m.updatedAt ? " · corregido" : ""}`}</Txt>
                    </View>
                    <Txt w="extrabold" size={17}>{`${num(m.liters)} L`}</Txt>
                    {canEdit ? <Icon name="edit" color={colors.textMuted} size={16} /> : null}
                  </Tap>
                ))}
              </View>
            ) : null}
            {records.length > shown.length ? (
              <Tap accessibilityRole="button" onPress={() => setShowAll(true)} style={{ alignSelf: "center", minHeight: 44, justifyContent: "center" }}>
                <Txt w="bold" size={14} color={colors.link}>{`Ver los ${records.length} registros`}</Txt>
              </Tap>
            ) : null}
          </Rise>
        </View>
      </ScrollView>

      <Sheet open={selling} onClose={() => setSelling(false)} title="Venta de leche">
        {noMilk ? (
          <View style={{ gap: 12 }}>
            <Banner icon="info" tone="warn" title="Todavía no hay leche para vender" text="No hay vacas en ordeño ni ordeños anotados. Anota primero el ordeño." />
            <Button label="Anotar ordeño" onPress={() => { setSelling(false); setOpen(true); }} />
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            <View role="radiogroup" accessibilityLabel="Cómo anotar la venta" style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              <Chip label="Automática con cada ordeño" active={sellAuto} onPress={() => setSellAuto(true)} />
              <Chip label="Anotar una venta" active={!sellAuto} onPress={() => setSellAuto(false)} />
            </View>
            {sellAuto ? (
              <>
                <Field label="Precio por litro" value={sellPrice.replace(/\B(?=(\d{3})+(?!\d))/g, ".")} onChangeText={(t) => setSellPrice(t.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="$" style={noOutline} />
                <Txt size={13} color={colors.textMuted}>Cada vez que anotes un ordeño se suma su venta en Costos: litros × precio. No tienes que anotarla dos veces. Las correcciones de un ordeño no cambian el ingreso ya anotado.</Txt>
                <Button label="Guardar precio" disabled={!(sellP > 0)} onPress={saveSale} />
              </>
            ) : (
              <>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <View style={{ flex: 1 }}><Field label="Litros vendidos" value={sellLiters} onChangeText={(t) => setSellLiters(clean(t))} keyboardType="decimal-pad" style={noOutline} /></View>
                  <View style={{ flex: 1 }}><Field label="Precio por litro" value={sellPrice.replace(/\B(?=(\d{3})+(?!\d))/g, ".")} onChangeText={(t) => setSellPrice(t.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="$" style={noOutline} /></View>
                </View>
                <Txt size={12} color={tooMuch ? colors.danger : colors.textMuted}>
                  {tooMuch ? `Es más de lo producido: en los últimos 30 días quedan ${num(available)} L sin vender.` : `Quedan ${num(available)} L producidos sin vender en los últimos 30 días.`}
                </Txt>
                {sellL > 0 && sellP > 0 && !tooMuch ? <Txt w="extrabold" size={20} color={colors.selva}>{`Total: ${money(Math.round(sellL * sellP))}`}</Txt> : null}
                <Button label="Anotar en Costos" disabled={!(sellL > 0 && sellP > 0) || tooMuch} onPress={saveSale} />
              </>
            )}
          </View>
        )}
      </Sheet>

      <Sheet open={!!fixing} onClose={() => setFixing(undefined)} title="Corregir ordeño">
        {fixing ? (
          <View style={{ gap: 12 }}>
            <Txt size={14} color={colors.textMuted}>{`${nameOf(fixing.animalId)} · ${shortDate(fixing.date, today)} · ${SESSION[fixing.session]}`}</Txt>
            <Field label="Litros" value={fixLiters} onChangeText={(t) => setFixLiters(clean(t))} keyboardType="decimal-pad" style={noOutline} />
            <Button label="Guardar corrección" disabled={!(liters(fixLiters) > 0)} onPress={saveFix} />
            <Button kind={confirmDelete ? "danger" : "ghost"} icon="trash" label={confirmDelete ? "Sí, borrar este registro" : "Borrar registro"} onPress={removeFix} />
            {confirmDelete ? <Txt size={13} color={colors.danger}>Se borra de este celular y de los demás al guardar en la nube.</Txt> : null}
          </View>
        ) : null}
      </Sheet>

      <Sheet open={open} onClose={() => setOpen(false)} title="Anotar ordeño">
        <View style={{ gap: 12, paddingBottom: 4 }}>
          <Segmented options={[{ id: "vaca", label: "Por vaca" }, { id: "tanque", label: "Total del tanque" }]} value={mode} onChange={setMode} />
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {(Object.keys(SESSION) as MilkRecord["session"][]).map((k) => <Chip key={k} label={SESSION[k]} active={session === k} onPress={() => setSession(k)} />)}
          </View>
          <DateField label="Fecha" value={date} onChange={setDate} />
          {mode === "tanque" ? (
            <Field label="Litros" value={tank} onChangeText={(t) => setTank(clean(t))} keyboardType="decimal-pad" placeholder="Ej: 85" style={noOutline} />
          ) : (
            (data?.cows ?? []).map((c) => (
              <View key={c.id} style={s.cow}>
                <EarTag code={c.tagVisual} size={30} tone={tagTone(c.sex)} />
                <Txt w="bold" size={15} style={{ flex: 1 }}>{animalLabel(c)}</Txt>
                <View style={s.lBox}>
                  <TextInput maxFontSizeMultiplier={1.2} value={perCow[c.id] ?? ""} onChangeText={(t) => setPerCow({ ...perCow, [c.id]: clean(t) })} keyboardType="decimal-pad"
                    placeholder="0" placeholderTextColor={colors.hint} accessibilityLabel={`Litros de ${animalLabel(c)}`} style={[s.input, { fontFamily: fonts.extrabold }, noOutline]} />
                  <Txt w="bold" size={14} color={colors.textMuted}>L</Txt>
                </View>
              </View>
            ))
          )}
          {!day || day > today ? <Txt size={13} color={colors.danger}>Revisa la fecha: no puede ser futura.</Txt> : null}
          <Button label={total > 0 ? `Guardar ${num(total)} litros` : "Escribe los litros"} disabled={!(total > 0) || !day || day > today} onPress={save} />
        </View>
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  sell: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.card, ...shadow },
  sellIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.limaSoft, alignItems: "center", justifyContent: "center" },
  main: { paddingTop: 14, paddingHorizontal: 16, gap: 14 },
  stat: { flex: 1, borderRadius: radius.md, paddingVertical: 14, paddingHorizontal: 12, gap: 2 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 10, ...shadow },
  chart: { flexDirection: "row", alignItems: "flex-end", height: 130, gap: 4 },
  barCol: { flex: 1, alignItems: "center", gap: 4 },
  bar: { width: "100%", borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  cow: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.crema, borderRadius: radius.md, paddingVertical: 6, paddingLeft: 10, paddingRight: 6 },
  lBox: { flexDirection: "row", alignItems: "center", gap: 4, width: 100, height: 48, borderRadius: 24, paddingHorizontal: 12, borderWidth: 2, borderColor: colors.selva, backgroundColor: colors.card },
  input: { flex: 1, minWidth: 0, fontSize: 18, color: colors.text, textAlign: "right", minHeight: 44 },
});
