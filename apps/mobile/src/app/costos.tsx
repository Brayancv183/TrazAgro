import { useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  colors, EXPENSE_CATEGORIES, fonts, INCOME_CATEGORIES, isMilkIncome, money, monthName, plural, shadow, shiftMonth, shortDate, todayDay,
  type Movement, type MovementKind, radius } from "@trazagro/shared";
import { periodRange, periodSummary, type CatGroup, type Period } from "../db/finca";
import { createMovement, deleteMovement, getFarm, listAnimals, listMilk, listMovements, updateMovement } from "../db/repo";
import { movementPhotos, setMovementPhoto } from "../db/photos";
import { pickPhoto } from "../ui/animales/photo";
import { ZoomImage } from "../ui/ZoomImage";
import { isPdf, openReceipt, pickReceiptPdf } from "../lib/receipts";
import { useFarmId } from "../lib/farm";
import { RequireWrite } from "../ui/NoPermission";
import { loadAuthors } from "../lib/people";
import { useDbQuery } from "../lib/useDb";
import { DateField, splitDay, toDay } from "../ui/DateField";
import { Icon } from "../ui/Icon";
import { Button, Chip, Empty, HeaderButton, Kicker, Sheet, Txt, Wave } from "../ui/kit";
import { Rise, Tap } from "../ui/motion";
import { Segmented } from "../ui/finca/parts";

const PALETTE = [colors.link, colors.tierra, colors.info, colors.rosa, colors.warn, colors.stone];
const PERIOD_NAME: Record<Period, string> = { mes: "Mes", tri: "Trim.", ano: "Año" };

/** Costos.dc + SheetMovimiento.dc: profit of the period, breakdown by category → movements, and the new-movement sheet. */
function CostosScreen() {
  const { farmId: farmParam } = useLocalSearchParams<{ farmId?: string }>();
  const farmId = useFarmId(farmParam);
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const today = todayDay();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [period, setPeriod] = useState<Period>("mes");
  const [kind, setKind] = useState<"gastos" | "ingresos">("gastos");
  const [open, setOpen] = useState<string>();
  const [form, setForm] = useState<MovementKind>();
  const [saved, setSaved] = useState<{ kind: MovementKind; amount: number; category: string; receipt: boolean }>();
  const [receiptFor, setReceiptFor] = useState<Movement>();
  const [fixing, setFixing] = useState(false);
  const { data, reload } = useDbQuery(async (d) => ({
    farm: await getFarm(d, farmId), movements: await listMovements(d, farmId), animals: await listAnimals(d, farmId), milk: await listMilk(d, farmId, "0000"),
    receipts: await movementPhotos(d, farmId),
  }), [farmId]);
  const receipts = data?.receipts ?? new Map<string, string>();

  const { from, to } = periodRange(period, month);
  const sum = periodSummary(data?.movements ?? [], from, to);
  const groups = kind === "gastos" ? sum.gastos : sum.ingresos;
  const total = kind === "gastos" ? sum.expense : sum.income;
  const cat = groups.find((g) => g.category === open);
  const months = period === "mes" ? 1 : period === "tri" ? 3 : 12;
  const active = (data?.animals ?? []).filter((a) => a.status === "activo").length;
  const liters = (data?.milk ?? []).filter((m) => m.date >= from && m.date <= to).reduce((n, m) => n + m.liters, 0);
  const isCurrent = month >= today.slice(0, 7);
  const label = period === "mes" ? monthName(month) : period === "tri" ? `${monthName(shiftMonth(month, -2)).split(" ")[0]} – ${monthName(month)}` : isCurrent ? "últimos 12 meses" : `12 meses a ${monthName(month)}`;

  const { data: authors } = useDbQuery((d) => loadAuthors(d, farmId), [farmId]);
  const by = (m: Movement) => { const who = isMilkIncome(m.id) ? undefined : authors?.of(m.createdBy); return who && (who === "Tú" ? "lo anotaste tú" : `anotó ${who}`); };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={[s.header, { paddingTop: insets.top + 16 }]}>
          <View style={s.headerTop}>
            <HeaderButton icon="back" label="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
            <Segmented variant="glass" height={38} style={{ width: 200 }} value={period} onChange={(p) => { setPeriod(p); setOpen(undefined); }}
              options={(Object.keys(PERIOD_NAME) as Period[]).map((p) => ({ id: p, label: PERIOD_NAME[p] }))} />
          </View>
          <View style={{ gap: 4 }}>
            <View style={s.kickerRow}>
              <View style={{ flex: 1 }}><Kicker>{`UTILIDAD · ${label.toUpperCase()}`}</Kicker></View>
              <Tap accessibilityRole="button" accessibilityLabel="Mes anterior" onPress={() => setMonth(shiftMonth(month, -1))} style={s.monthBtn}>
                <Icon name="back" color={colors.onDark} size={16} />
              </Tap>
              <Tap accessibilityRole="button" accessibilityLabel="Mes siguiente" disabled={isCurrent} onPress={() => setMonth(shiftMonth(month, 1))} style={s.monthBtn}>
                <Icon name="chevron" color={colors.onDark} size={16} />
              </Tap>
            </View>
            <Txt w="extrabold" size={38} color={sum.profit < 0 ? colors.rosaSoft : colors.onDark} style={{ letterSpacing: -0.76, lineHeight: 42 }}>{money(sum.profit)}</Txt>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Total label="Ingresos" value={sum.income} />
            <Total label="Gastos" value={sum.expense} />
          </View>
        </View>
        <Wave height={40} />

        <View style={s.main}>
          <Rise index={0} style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Tap accessibilityRole="button" accessibilityLabel="Gasto" onPress={() => { setSaved(undefined); setForm("gasto"); }} style={[s.newBtn, { backgroundColor: colors.dangerSoft }]}>
                <Icon name="minus" color={colors.urgentText} size={18} width={2.6} />
                <Txt w="bold" size={15} color={colors.urgentText}>Gasto</Txt>
              </Tap>
            </View>
            <View style={{ flex: 1 }}>
              <Tap accessibilityRole="button" accessibilityLabel="Ingreso" onPress={() => { setSaved(undefined); setForm("ingreso"); }} style={[s.newBtn, { backgroundColor: colors.limaSoft }]}>
                <Icon name="plus" color={colors.selva} size={18} width={2.6} />
                <Txt w="bold" size={15} color={colors.selva}>Ingreso</Txt>
              </Tap>
            </View>
          </Rise>

          <Rise index={1}>
            <View style={s.card}>
              <View style={s.cardHead}>
                <Txt w="extrabold" size={16} style={{ flex: 1, lineHeight: 19 }} numberOfLines={2}>
                  {cat ? cat.category : kind === "gastos" ? "¿En qué se va la plata?" : "¿De dónde entra la plata?"}
                </Txt>
                <Segmented variant="tint" height={34} style={{ width: 156 }} value={kind} onChange={(k) => { setKind(k); setOpen(undefined); }}
                  options={[{ id: "gastos", label: "Gastos" }, { id: "ingresos", label: "Ingresos" }]} />
              </View>
              {cat ? (
                <View style={s.crumbs}>
                  <Tap accessibilityRole="button" accessibilityLabel="Todo" onPress={() => setOpen(undefined)} style={[s.crumb, { backgroundColor: colors.tint }]}>
                    <Txt w="bold" size={13} color={colors.selva}>Todo</Txt>
                  </Tap>
                  <Txt size={13} color={colors.hint}>›</Txt>
                  <View style={[s.crumb, { backgroundColor: colors.selva }]}><Txt w="bold" size={13} color={colors.onDark}>{cat.category}</Txt></View>
                </View>
              ) : null}

              {!groups.length ? (
                <Empty title="Sin movimientos" text="Anota un gasto o un ingreso. Las ventas y compras de animales se anotan solas." />
              ) : cat ? (
                <Breakdown color={PALETTE[groups.indexOf(cat) % PALETTE.length]!} rows={cat.items.map((m) => ({
                  key: m.id, name: m.description || m.category, sign: m.kind === "ingreso" ? "+" : "−", amount: m.amount, thumb: receipts.get(m.id),
                  sub: `${shortDate(m.date, today)}${receipts.has(m.id) ? " · con recibo" : ""}${by(m) ? ` · ${by(m)}` : ""}`, onPress: () => { setFixing(false); setReceiptFor(m); },
                }))} total={cat.amount} />
              ) : (
                <Breakdown rows={groups.map((g: CatGroup, i) => ({
                  key: g.category, name: g.category, sub: `${total ? Math.round((g.amount / total) * 100) : 0} % · ${plural(g.items.length, "movimiento", "movimientos")}`,
                  amount: g.amount, color: PALETTE[i % PALETTE.length], onPress: () => setOpen(g.category),
                }))} total={total} />
              )}
              {groups.length ? (
                <Txt size={12} color={colors.textMuted} style={{ textAlign: "center" }}>
                  {cat ? "Toca un movimiento para corregirlo, borrarlo o ponerle el recibo" : "Toca una categoría para ver cada movimiento"}
                </Txt>
              ) : null}
            </View>
          </Rise>

          <Rise index={2}>
            <Tap accessibilityRole="link" accessibilityLabel="Rentabilidad y métricas" onPress={() => router.push("/metricas")} style={s.rent}>
              <View style={s.rentIcon}><Icon name="chart" color={colors.selva} size={22} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt w="extrabold" size={15} color={colors.onDark}>Rentabilidad y métricas</Txt>
                <Txt size={12} color={colors.onDarkMuted}>Natalidad, ganancia de peso y utilidad por animal</Txt>
              </View>
              <Icon name="chevron" color={colors.lima} size={20} />
            </Tap>
          </Rise>

          <Rise index={3} style={{ flexDirection: "row", gap: 10 }}>
            <Mini label="Costo por animal" value={active && sum.expense ? money(Math.round(sum.expense / active / months)) : "—"} sub="al mes" />
            <Mini label="Costo por litro" value={liters && sum.expense ? money(Math.round(sum.expense / liters)) : "—"} sub={liters ? "promedio" : "sin leche anotada"} />
          </Rise>
        </View>
      </ScrollView>

      <Sheet open={!!form} onClose={() => setForm(undefined)} title={saved ? "" : "Nuevo movimiento"}>
        {saved ? (
          <View accessibilityRole="summary" style={{ alignItems: "center", gap: 10, paddingVertical: 4 }}>
            <View style={s.doneIcon}><Icon name="check" color={colors.selva} size={36} width={2.6} /></View>
            <Txt w="extrabold" size={24}>{saved.kind === "gasto" ? "Gasto guardado" : "Ingreso guardado"}</Txt>
            <Txt size={14} color={colors.textMuted} style={{ textAlign: "center", lineHeight: 21 }}>{`${money(saved.amount)} en ${saved.category}${saved.receipt ? ", con el recibo" : ""}. Ya aparece en el desglose de Costos.`}</Txt>
            <View style={{ flexDirection: "row", gap: 10, alignSelf: "stretch", marginTop: 6 }}>
              <View style={{ flex: 1 }}><Button kind="soft" label="Otro" onPress={() => setSaved(undefined)} /></View>
              <View style={{ flex: 1.4 }}><Button label="Ver en Costos" onPress={() => setForm(undefined)} /></View>
            </View>
          </View>
        ) : form ? (
          <MovementForm key={form} kind={form} onKind={setForm} onSave={async ({ receipt, ...input }) => {
            const m = await createMovement(db, { farmId, kind: form, ...input });
            if (receipt) await setMovementPhoto(db, farmId, m.id, receipt);
            setMonth(input.date.slice(0, 7));
            setKind(form === "gasto" ? "gastos" : "ingresos");
            setOpen(undefined);
            setSaved({ kind: form, amount: input.amount, category: input.category, receipt: !!receipt });
            reload();
          }} />
        ) : null}
      </Sheet>

      <Sheet open={!!receiptFor} onClose={() => setReceiptFor(undefined)} title={fixing ? "Corregir movimiento" : "Movimiento"}>
        {receiptFor && fixing ? (
          <MovementForm kind={receiptFor.kind} edit={receiptFor} onSave={async ({ receipt: _r, ...input }) => {
            await updateMovement(db, receiptFor, input);
            setMonth(input.date.slice(0, 7));
            if (input.category !== receiptFor.category) setOpen(undefined);
            setReceiptFor(undefined);
            reload();
          }} onDelete={async () => {
            await deleteMovement(db, receiptFor);
            await setMovementPhoto(db, farmId, receiptFor.id, undefined);
            setReceiptFor(undefined);
            reload();
          }} />
        ) : receiptFor ? (
          <ReceiptSheet by={by(receiptFor)} onFix={() => setFixing(true)} movement={receiptFor} uri={receipts.get(receiptFor.id)} onChange={async (uri) => {
            await setMovementPhoto(db, farmId, receiptFor.id, uri);
            reload();
          }} />
        ) : null}
      </Sheet>
    </View>
  );
}

/** One movement: correct it, and its receipt (see it big, take or pick a new one, or remove it). */
function ReceiptSheet({ movement, by, uri, onChange, onFix }: { movement: Movement; by?: string; uri?: string; onFix: () => void; onChange: (uri?: string) => Promise<void> }) {
  const [problem, setProblem] = useState<string>();
  return (
    <View style={{ gap: 12 }}>
      <Txt w="bold" size={15}>{`${movement.description || movement.category} · ${money(movement.amount)}`}</Txt>
      <Txt size={13} color={colors.textMuted}>{`${shortDate(movement.date, todayDay())}${movement.updatedAt && !isMilkIncome(movement.id) ? " · corregido" : ""}${by ? ` · ${by}` : ""}`}</Txt>
      {isMilkIncome(movement.id)
        ? <Txt size={13} color={colors.textMuted}>Este ingreso sale solo de los ordeños. Para cambiarlo, corrige o borra el ordeño en Leche.</Txt>
        : <Button kind="soft" icon="edit" label="Corregir o borrar" onPress={onFix} />}
      {uri ? <ReceiptView uri={uri} big caption={`Recibo: ${movement.description || movement.category}`} /> : (
        <View style={[s.photo, { minHeight: 90 }]}>
          <Icon name="camera" color={colors.selva} size={22} />
          <Txt size={13} color={colors.textMuted} style={{ flex: 1 }}>Todavía sin recibo. Tómale una foto, súbela de la galería o elige un PDF (factura electrónica, comprobante): se guarda con el movimiento y se respalda en la nube.</Txt>
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Chip label={uri ? "Cambiar con la cámara" : "Cámara"} onPress={async () => { const p = await pickPhoto("camera"); if (p) await onChange(p); }} />
        <Chip label="Galería" onPress={async () => { const p = await pickPhoto("library"); if (p) await onChange(p); }} />
        <Chip label="PDF" onPress={async () => {
          setProblem(undefined);
          const p = await pickReceiptPdf();
          if (p && "error" in p) setProblem(p.error); else if (p) await onChange(p.uri);
        }} />
        {uri ? <Chip label="Quitar el recibo" onPress={() => onChange(undefined)} /> : null}
      </View>
      {problem ? <Txt w="semibold" size={13} color={colors.danger}>{problem}</Txt> : null}
    </View>
  );
}

/** A receipt: a photo (tap to see it big) or a PDF (tap to open it with the phone's PDF viewer). */
function ReceiptView({ uri, caption, big, form }: { uri: string; caption: string; big?: boolean; form?: boolean }) {
  const [failed, setFailed] = useState(false);
  const style = big ? s.receiptBig : form ? s.thumbForm : s.thumb;
  if (!isPdf(uri)) return <ZoomImage uri={uri} style={style} caption={caption} />;
  return (
    <Tap accessibilityRole="button" accessibilityLabel={`${caption}, PDF. Abrir`} onPress={async () => setFailed(!(await openReceipt(uri)))}
      style={[style, s.pdf, big && { height: 140, gap: 6 }]}>
      <Icon name="report" color={colors.selva} size={big ? 34 : 18} />
      <Txt w="extrabold" size={big ? 15 : 10} color={colors.selva}>PDF</Txt>
      {big ? <Txt size={13} color={failed ? colors.danger : colors.textMuted}>{failed ? "No se pudo abrir: instala un lector de PDF" : "Toca para abrirlo"}</Txt> : null}
    </Tap>
  );
}

function Breakdown({ rows, total, color }: { rows: { key: string; name: string; sub: string; amount: number; color?: string; sign?: string; thumb?: string; onPress?: () => void }[]; total: number; color?: string }) {
  const tone = (r: { color?: string }, i: number) => ({ backgroundColor: r.color ?? color, opacity: Math.max(0.35, 1 - i * 0.15) });
  return (
    <>
      <View style={s.stack}>
        {rows.map((r, i) => <View key={r.key} style={[{ flex: total ? Math.max(r.amount / total, 0.01) : 1 }, tone(r, i)]} />)}
      </View>
      <View>
        {rows.map((r, i) => {
          const body = (
            <>
              {r.thumb ? <ReceiptView uri={r.thumb} caption={r.name} /> : <View style={[s.dot, tone(r, i)]} />}
              <View style={{ flex: 1, gap: 1 }}>
                <Txt w="semibold" size={15} numberOfLines={1}>{r.name}</Txt>
                <Txt size={12} color={colors.textMuted}>{r.sub}</Txt>
              </View>
              <Txt w="extrabold" size={15}>{`${r.sign ?? ""}${money(r.amount)}`}</Txt>
              {r.onPress ? <Icon name="chevron" color={colors.hint} size={18} /> : null}
            </>
          );
          const style = [s.row, i < rows.length - 1 && s.rowLine];
          return r.onPress
            ? <Tap key={r.key} accessibilityRole="button" accessibilityLabel={`${r.name}: ${money(r.amount)}`} onPress={r.onPress} style={style}>{body}</Tap>
            : <View key={r.key} style={style}>{body}</View>;
        })}
      </View>
    </>
  );
}

function Total({ label, value }: { label: string; value: number }) {
  return (
    <View style={s.total}>
      <Txt size={12} color={colors.onDarkMuted}>{label}</Txt>
      <Txt w="extrabold" size={17} color={colors.onDark}>{money(value)}</Txt>
    </View>
  );
}

function Mini({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <View style={s.mini}>
      <Txt size={12} color={colors.textMuted}>{label}</Txt>
      <Txt w="extrabold" size={18}>{value}</Txt>
      <Txt size={11} color={colors.textMuted}>{sub}</Txt>
    </View>
  );
}

function MovementForm({ kind, onKind, onSave, edit, onDelete }: { kind: MovementKind; onKind?: (k: MovementKind) => void; edit?: Movement; onDelete?: () => Promise<void>; onSave: (m: { category: string; amount: number; date: string; description: string; receipt?: string }) => Promise<void> }) {
  const base = kind === "gasto" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const cats = edit && !base.includes(edit.category) ? [edit.category, ...base] : base;
  const [category, setCategory] = useState(edit?.category ?? cats[0]!);
  const [amount, setAmount] = useState(edit ? String(Math.round(edit.amount)) : "");
  const [date, setDate] = useState(splitDay(edit?.date ?? todayDay()));
  const [description, setDescription] = useState(edit?.description ?? "");
  const [confirm, setConfirm] = useState(false);
  const [receipt, setReceipt] = useState<string>();
  const [error, setError] = useState<string>();
  const accent = kind === "gasto" ? colors.danger : colors.selva;

  async function save() {
    const value = Number(amount.replace(/\D/g, ""));
    const day = toDay(date);
    if (!(value > 0)) return setError("Escribe el valor.");
    if (!day || day > todayDay()) return setError("Revisa la fecha.");
    await onSave({ category, amount: value, date: day, description: description.trim(), receipt });
  }

  return (
    <View style={{ gap: 12 }}>
      {onKind ? (
        <Segmented variant="tint" height={36} fontSize={14} pillColor={accent} value={kind} onChange={onKind}
          options={[{ id: "gasto", label: "Gasto" }, { id: "ingreso", label: "Ingreso" }]} />
      ) : null}
      <View style={s.amount}>
        <Txt w="extrabold" size={26} color={colors.textMuted}>$</Txt>
        <TextInput maxFontSizeMultiplier={1.2} value={amount.replace(/\B(?=(\d{3})+(?!\d))/g, ".")} onChangeText={(t) => { setError(undefined); setAmount(t.replace(/\D/g, "")); }}
          keyboardType="number-pad" placeholder="Ej: 320000" placeholderTextColor={colors.hint} accessibilityLabel="Valor"
          style={[s.amountInput, { fontFamily: fonts.extrabold }]} />
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Categoría" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {cats.map((c) => {
          const on = category === c;
          return (
            <Tap key={c} accessibilityRole="radio" accessibilityLabel={c} accessibilityState={{ selected: on, checked: on }} aria-checked={on}
              onPress={() => setCategory(c)} style={[s.cat, on ? { backgroundColor: accent, borderColor: accent } : null]}>
              <Txt w="semibold" size={14} color={on ? colors.onDark : colors.text}>{c}</Txt>
            </Tap>
          );
        })}
      </View>
      <View style={{ gap: 6 }}>
        <Txt w="bold" size={13} color={colors.textMuted}>Notas (opcional)</Txt>
        <TextInput maxFontSizeMultiplier={1.2} value={description} onChangeText={setDescription} accessibilityLabel="Notas (opcional)" placeholderTextColor={colors.hint}
          multiline maxLength={300} textAlignVertical="top"
          placeholder={kind === "gasto" ? "Ej: Sal mineralizada, 4 bultos, almacén El Ganadero" : "Ej: Leche de la quincena, pagó Colanta"} style={[s.detail, { fontFamily: fonts.regular, minHeight: 64, paddingTop: 12 }]} />
      </View>
      <DateField label="Fecha" value={date} onChange={(v) => { setError(undefined); setDate(v); }} />
      {edit ? null : <View style={s.photo}>
        {receipt ? <ReceiptView uri={receipt} form caption="Recibo" /> : <Icon name="camera" color={colors.selva} size={22} />}
        <View style={{ flex: 1, gap: 6, paddingVertical: 10 }}>
          <Txt w="bold" size={14} color={colors.selva}>{receipt ? (isPdf(receipt) ? "Recibo en PDF listo" : "Recibo listo") : `Recibo${kind === "gasto" ? "" : " o soporte"}: foto o PDF (opcional)`}</Txt>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Chip label="Cámara" onPress={async () => setReceipt((await pickPhoto("camera")) ?? receipt)} />
            <Chip label="Galería" onPress={async () => setReceipt((await pickPhoto("library")) ?? receipt)} />
            <Chip label="PDF" onPress={async () => {
              setError(undefined);
              const p = await pickReceiptPdf();
              if (p && "error" in p) setError(p.error); else if (p) setReceipt(p.uri);
            }} />
            {receipt ? <Chip label="Quitar" onPress={() => setReceipt(undefined)} /> : null}
          </View>
        </View>
      </View>}
      {error ? <Txt w="semibold" size={14} color={colors.danger}>{error}</Txt> : null}
      <Button kind={kind === "gasto" ? "danger" : "primary"} label={edit ? "Guardar corrección" : kind === "gasto" ? "Guardar gasto" : "Guardar ingreso"} onPress={save} style={{ backgroundColor: accent }} />
      {onDelete ? <Button kind={confirm ? "danger" : "ghost"} icon="trash" label={confirm ? "Sí, borrar este movimiento" : "Borrar movimiento"} onPress={() => (confirm ? onDelete() : setConfirm(true))} /> : null}
      {confirm ? <Txt size={13} color={colors.danger}>Se borra de Costos y de los demás celulares. Los animales y el inventario no cambian.</Txt> : null}
    </View>
  );
}

const s = StyleSheet.create({
  header: { backgroundColor: colors.selva, paddingHorizontal: 16, paddingBottom: 6, gap: 12 },
  headerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  kickerRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  monthBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: colors.glassLine, alignItems: "center", justifyContent: "center" },
  total: { flex: 1, backgroundColor: "rgba(255,255,255,0.1)", borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 12 },
  main: { paddingHorizontal: 16, gap: 12 },
  newBtn: { height: 54, borderRadius: 27, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 12, ...shadow },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  crumbs: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  crumb: { height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: "center" },
  stack: { flexDirection: "row", height: 14, borderRadius: 7, overflow: "hidden", gap: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingVertical: 6 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  dot: { width: 12, height: 12, borderRadius: 6 },
  rent: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: colors.selva },
  rentIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.lima, alignItems: "center", justifyContent: "center" },
  mini: { flex: 1, backgroundColor: colors.card, borderRadius: radius.md, padding: 14, gap: 2, ...shadow },
  amount: { flexDirection: "row", alignItems: "center", gap: 6, height: 64, paddingHorizontal: 20, borderRadius: 32, backgroundColor: colors.crema },
  amountInput: { flex: 1, minWidth: 0, fontSize: 28, color: colors.text },
  cat: { height: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: colors.outline, backgroundColor: colors.card, justifyContent: "center" },
  detail: { paddingHorizontal: 18, paddingBottom: 12, borderRadius: radius.lg, backgroundColor: colors.crema, fontSize: 15, color: colors.text },
  thumb: { width: 36, height: 36, borderRadius: 8 },
  thumbForm: { width: 56, height: 56, borderRadius: 12 },
  receiptBig: { width: "100%", height: 320, borderRadius: radius.md },
  pdf: { backgroundColor: colors.limaSoft, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: colors.ring },
  photo: { minHeight: 60, borderRadius: radius.lg, borderWidth: 2, borderStyle: "dashed", borderColor: colors.ring, backgroundColor: colors.tint, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 12 },
  doneIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.limaSoft, alignItems: "center", justifyContent: "center" },
});

// The farm's books are only for the owner and administrators.
export default function Screen() {
  return <RequireWrite table="movements"><CostosScreen /></RequireWrite>;
}
