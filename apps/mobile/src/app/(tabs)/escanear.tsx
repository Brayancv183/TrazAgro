import { useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { animalLabel, colors, fonts, plural, shadow, type Animal, radius } from "@trazagro/shared";
import { findByTag, getAnimal, listLots } from "../../db/repo";
import { useFarm } from "../../lib/farm";
import { useDbQuery } from "../../lib/useDb";
import { Icon } from "../../ui/Icon";
import { EarTag, Txt, tagTone } from "../../ui/kit";
import { Rise, Tap } from "../../ui/motion";
import { FlowHeader, Grow, noOutline, RoundButton, Segmented } from "../../ui/campo/parts";
import { TAB_BAR_SPACE } from "../../ui/TabBar";
import { parseAnimalCode, QrScanner } from "../../ui/QrScanner";

type Mode = "rfid" | "qr" | "manual";
const MODES: { id: Mode; label: string }[] = [{ id: "rfid", label: "Chip del arete" }, { id: "qr", label: "Código QR" }, { id: "manual", label: "Manual" }];
const HINT: Record<Mode, string> = {
  rfid: "Acerca el lector Bluetooth al arete del animal. El número aparece solo y se busca sin internet.",
  qr: "Apunta la cámara al código QR impreso del animal (para los que no tienen chip). Lo encuentra solo.",
  manual: "Escribe el número visible en el arete.",
};
const NIGHT = "#101A12";
const BRIGHT = colors.pasto;

/**
 * Find an animal by ear tag or RFID (Escanear.dc). Bluetooth RFID readers type the code like a keyboard and
 * press Enter, so a focused field is all they need. "Modo corral" (CorralRapido.dc) collects several animals
 * and sends them together to one record.
 */
export default function EscanearScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { farm, farms, can, selectFarm } = useFarm();
  const canEdit = can("events");
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [mode, setMode] = useState<Mode>("rfid");
  const [code, setCode] = useState("");
  const [focused, setFocused] = useState(false);
  const [corral, setCorral] = useState(false);
  const [batch, setBatch] = useState<Animal[]>([]);
  const [found, setFound] = useState<Animal>();
  const [notFound, setNotFound] = useState<string>();
  /** A TrazAgro QR whose animal isn't on this phone (or not in this farm): an explanation, never "register it". */
  const [qrMiss, setQrMiss] = useState<string>();
  const [last, setLast] = useState<string>();
  const { data: lots } = useDbQuery((d) => (farm ? listLots(d, farm.id) : Promise.resolve([])), [farm?.id]);
  const lotName = (a: Animal) => lots?.find((l) => l.id === a.lotId)?.name.split(" · ")[0];

  async function lookup(raw?: string) {
    const c = (raw ?? code).trim();
    if (!c || !farm) return input.current?.focus();
    setNotFound(undefined);
    setQrMiss(undefined);
    // A TrazAgro QR label carries the animal id; anything else is looked up as an ear tag or chip number.
    const qr = parseAnimalCode(c);
    const byId = qr.id ? await getAnimal(db, qr.id) : null;
    // The animal is in another farm of this phone: outside the corral, switch to that farm and open its ficha.
    if (byId && byId.farmId !== farm.id && byId.status === "activo") {
      const other = farms.find((f) => f.id === byId.farmId);
      setCode("");
      if (other && !corral) {
        await selectFarm(other.id);
        return router.push({ pathname: "/animal/[id]", params: { id: byId.id } });
      }
      setFound(undefined);
      return setQrMiss(`${animalLabel(byId)} es de la finca ${other?.name ?? "otra finca"}${corral ? ": sal del corral y cámbiate de finca para leerlo." : "."}`);
    }
    const a = byId && byId.farmId === farm.id ? byId : qr.id ? (qr.tag ? await findByTag(db, farm.id, qr.tag) : null) : await findByTag(db, farm.id, c);
    setCode("");
    input.current?.focus();
    if (!a || a.status !== "activo") {
      setFound(undefined);
      if (!qr.id) return setNotFound(c);
      // Its QR is TrazAgro's but the animal isn't here: it belongs to someone else's farm or hasn't reached this phone yet.
      return setQrMiss(byId ? `${animalLabel(byId)} ya no está activo en la finca (vendido, muerto o dado de baja).`
        : "Este animal no está en este celular. Si es de tu finca, actualiza (desliza hacia abajo en Inicio) para traer lo último de la nube; si es de otra finca, pídele al dueño que te agregue en Usuarios.");
    }
    // A TrazAgro QR names one animal: open its ficha right away.
    if (!corral && qr.id && raw) return router.push({ pathname: "/animal/[id]", params: { id: a.id } });
    if (!corral) return setFound(a);
    setLast(batch.some((b) => b.id === a.id) ? `${animalLabel(a)} ya estaba en el corral` : `Agregado: ${animalLabel(a)}`);
    setBatch((b) => (b.some((x) => x.id === a.id) ? b : [a, ...b]));
  }

  function startCorral(first?: Animal) {
    setCorral(true);
    setNotFound(undefined);
    setFound(undefined);
    if (first) { setBatch([first]); setLast(`Agregado: ${animalLabel(first)}`); }
    setTimeout(() => input.current?.focus(), 50);
  }

  const reader = (dark: boolean) => (
    <TextInput maxFontSizeMultiplier={1.2} ref={input} value={code} onChangeText={(t) => { setNotFound(undefined); setQrMiss(undefined); setCode(t); }} onSubmitEditing={() => lookup()}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      placeholder="Arete o chip" placeholderTextColor={dark ? "rgba(221,231,222,0.55)" : colors.hint} autoFocus returnKeyType="search" autoCapitalize="characters"
      blurOnSubmit={false} accessibilityLabel="Número del arete o del chip"
      style={[dark ? s.darkInput : s.lightInput, { fontFamily: fonts.extrabold }, noOutline]} />
  );

  if (corral) {
    return (
      <Corral batch={batch} last={last} canEdit={canEdit} reader={reader(false)} notFound={notFound} qrMiss={qrMiss} lotName={lotName}
        onAdd={() => lookup()} hasCode={!!code.trim()}
        onExit={() => { setCorral(false); setBatch([]); setLast(undefined); setNotFound(undefined); setQrMiss(undefined); }}
        onRemove={(id) => setBatch((b) => b.filter((x) => x.id !== id))}
        onRegister={() => router.push({ pathname: "/evento/nuevo", params: { animalIds: batch.map((a) => a.id).join(",") } })}
        onNewAnimal={(tag) => router.push({ pathname: "/animal/nuevo", params: { tag } })} />
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: NIGHT }} behavior="padding">
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: TAB_BAR_SPACE }} keyboardShouldPersistTaps="handled">
        <Top onClose={() => router.navigate("/")} />
        <Segmented dark options={MODES} value={mode} onChange={(m) => { setMode(m); if (m !== "qr") setTimeout(() => input.current?.focus(), 50); }} style={{ marginHorizontal: 16, marginTop: 8 }} />

        <View style={s.stage}>
          <Frame>
            {mode === "rfid" ? <RfidWaves /> : null}
            {mode === "qr" ? (
              <QrScanner size={232} onCode={(t) => lookup(t)} />
            ) : null}
            {mode === "manual" ? <Txt w="bold" size={13} color={colors.onDarkMuted}>Número de arete</Txt> : null}
            {mode !== "qr" ? (
              <View style={{ width: 210, gap: 8 }}>
                {reader(true)}
                <Tap accessibilityRole="button" accessibilityLabel="Buscar" onPress={() => lookup()} disabled={!code.trim()} style={s.findBtn}>
                  <Icon name="search" color={colors.selva} size={18} width={2.6} />
                  <Txt w="extrabold" size={15} color={colors.selva}>Buscar</Txt>
                </Tap>
              </View>
            ) : null}
          </Frame>
          <Txt size={15} color={colors.onDarkMuted} style={{ textAlign: "center", maxWidth: 290, lineHeight: 22 }}>{HINT[mode]}</Txt>
          <View style={s.status}>
            <View style={[s.dot, { backgroundColor: focused && mode !== "qr" ? BRIGHT : colors.hint }]} />
            <Txt w="bold" size={13} color={colors.onDarkMuted}>{focused && mode !== "qr" ? "Listo para leer · lector Bluetooth o teclado" : "Toca el campo para leer el arete"}</Txt>
          </View>
        </View>

        <Rise index={1} key={found?.id ?? notFound ?? qrMiss ?? "idle"} style={s.sheet}>
          {found ? (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={s.short}><Txt w="extrabold" size={15} color={colors.selva}>{found.tagVisual ? found.tagVisual.slice(-3) : "—"}</Txt></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Icon name="check" color={colors.link} size={14} width={3} />
                    <Txt w="bold" size={12} color={colors.link}>Animal encontrado</Txt>
                  </View>
                  <Txt w="extrabold" size={17}>{[found.name, found.tagVisual && `#${found.tagVisual}`].filter(Boolean).join(" · ") || "Sin arete"}</Txt>
                  <Txt size={13} color={colors.textMuted}>{[found.breed, lotName(found)].filter(Boolean).join(" · ") || "Sin raza ni lote"}</Txt>
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Grow>
                  <Tap accessibilityRole="button" accessibilityLabel="Ver ficha" onPress={() => router.push({ pathname: "/animal/[id]", params: { id: found.id } })} style={s.ghostBtn}>
                    <Txt w="bold" size={15}>Ver ficha</Txt>
                  </Tap>
                </Grow>
                <Grow>
                  <Tap accessibilityRole="button" accessibilityLabel="Modo corral" onPress={() => startCorral(found)} style={s.greenBtn}>
                    <Txt w="extrabold" size={15} color={colors.onDark}>Modo corral</Txt>
                  </Tap>
                </Grow>
              </View>
            </>
          ) : qrMiss ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={[s.short, { backgroundColor: colors.warnSoft }]}><Icon name="tag" color={colors.warn} size={22} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt w="extrabold" size={16}>Código QR de TrazAgro</Txt>
                <Txt size={13} color={colors.textMuted}>{qrMiss}</Txt>
              </View>
            </View>
          ) : notFound ? (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={[s.short, { backgroundColor: colors.warnSoft }]}><Icon name="tag" color={colors.warn} size={22} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt w="extrabold" size={16}>{`No hay un animal activo con “${notFound}”`}</Txt>
                  <Txt size={13} color={colors.textMuted}>Revisa el número o regístralo ahora con ese arete.</Txt>
                </View>
              </View>
              {canEdit ? (
                <Tap accessibilityRole="button" accessibilityLabel={`Registrar con ${notFound}`} onPress={() => router.push({ pathname: "/animal/nuevo", params: { tag: notFound } })} style={s.greenBtn}>
                  <Icon name="plus" color={colors.onDark} size={18} width={2.6} />
                  <Txt w="extrabold" size={15} color={colors.onDark}>{`Registrar con ${notFound}`}</Txt>
                </Tap>
              ) : null}
            </>
          ) : (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={s.short}><Icon name="lots" color={colors.selva} size={22} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt w="extrabold" size={16}>¿Varios animales en la manga?</Txt>
                  <Txt size={13} color={colors.textMuted}>Lee uno tras otro y regístrales la vacuna o el pesaje a todos juntos.</Txt>
                </View>
              </View>
              <Tap accessibilityRole="button" accessibilityLabel="Corral rápido" onPress={() => startCorral()} style={s.greenBtn}>
                <Txt w="extrabold" size={15} color={colors.onDark}>Modo corral</Txt>
              </Tap>
            </>
          )}
        </Rise>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Top({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.top, { paddingTop: insets.top + 12 }]}>
      <Tap accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} style={s.glassBtn}>
        <Icon name="x" color={colors.onDark} size={22} width={2.2} />
      </Tap>
      <Txt w="extrabold" size={16} color={colors.onDark}>Identificar animal</Txt>
      <View style={{ width: 44 }} />
    </View>
  );
}

/** 260 px viewfinder: soft green glow and four bright corner brackets. */
function Frame({ children }: { children: React.ReactNode }) {
  const corner = (pos: object, r: object) => <View pointerEvents="none" style={[s.corner, pos, r]} />;
  return (
    <View style={s.frame}>
      <Svg width={260} height={260} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="45%" r="70%">
            <Stop offset="0" stopColor={colors.hoja} stopOpacity={0.35} />
            <Stop offset="1" stopColor={NIGHT} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={260} height={260} rx={28} fill="url(#glow)" />
      </Svg>
      {corner({ top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4 }, { borderTopLeftRadius: 24 })}
      {corner({ top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4 }, { borderTopRightRadius: 24 })}
      {corner({ bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4 }, { borderBottomLeftRadius: 24 })}
      {corner({ bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4 }, { borderBottomRightRadius: 24 })}
      {children}
    </View>
  );
}

function RfidWaves() {
  return (
    <Svg width={72} height={72} viewBox="0 0 24 24" fill="none" stroke={colors.lima} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M5 12.5a10 10 0 0 1 14 0" /><Path d="M8.5 16a5 5 0 0 1 7 0" /><Path d="M2 9a14 14 0 0 1 20 0" /><Circle cx={12} cy={19.5} r={1} />
    </Svg>
  );
}


/**
 * Modo corral, kept simple for the manga: read ear tags one after the other (a Bluetooth reader types them and
 * presses Enter), see the count and the list, then one button registers the same thing for all of them.
 */
function Corral({ batch, last, canEdit, reader, notFound, qrMiss, lotName, hasCode, onAdd, onExit, onRemove, onRegister, onNewAnimal }: {
  batch: Animal[]; last?: string; canEdit: boolean; reader: React.ReactNode; notFound?: string; qrMiss?: string; lotName: (a: Animal) => string | undefined; hasCode: boolean;
  onAdd: () => void; onExit: () => void; onRemove: (id: string) => void; onRegister: () => void; onNewAnimal: (tag: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const head = batch[0];
  const n = batch.length;
  const bottom = Math.max(insets.bottom, 16) + 68 + 12;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ paddingBottom: bottom + 90 }} keyboardShouldPersistTaps="handled">
        <FlowHeader left={<RoundButton icon="x" label="Salir del modo corral" onPress={onExit} />} kicker="MODO CORRAL">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <View style={s.count} accessibilityLabel={`${plural(n, "animal", "animales")} en el corral`}>
              <Txt w="extrabold" size={34} color={colors.selva} style={{ lineHeight: 38 }}>{n}</Txt>
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Txt w="extrabold" size={22} color={colors.onDark} numberOfLines={1}>{n ? (n === 1 ? "animal leído" : "animales leídos") : "Lee el primer arete"}</Txt>
              <Txt size={14} color={colors.onDarkMuted} numberOfLines={2}>
                {head ? `Último: ${[animalLabel(head), head.tagVisual && `#${head.tagVisual}`, lotName(head)].filter(Boolean).join(" · ")}${last ? ` · ${last}` : ""}` : "Acerca el lector o escribe el número y presiona Enter."}
              </Txt>
            </View>
          </View>
        </FlowHeader>

        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <Rise index={0} style={s.readerCard}>
            <Icon name="scan" color={colors.selva} size={26} />
            <View style={{ flex: 1 }}>{reader}</View>
            <Tap accessibilityRole="button" accessibilityLabel="Agregar al corral" onPress={onAdd} disabled={!hasCode} style={s.addBtn}>
              <Icon name="plus" color={colors.onDark} size={22} width={2.6} />
            </Tap>
          </Rise>
          {qrMiss ? (
            <View style={s.warnRow}>
              <Txt w="bold" size={14} color={colors.signalText} style={{ flex: 1 }}>{qrMiss}</Txt>
            </View>
          ) : null}
          {notFound ? (
            <View style={s.warnRow}>
              <Txt w="bold" size={14} color={colors.signalText} style={{ flex: 1 }}>{`No hay un animal activo con “${notFound}”`}</Txt>
              {canEdit ? (
                <Tap accessibilityRole="button" accessibilityLabel={`Registrar con ${notFound}`} onPress={() => onNewAnimal(notFound)} style={{ minHeight: 44, justifyContent: "center" }}>
                  <Txt w="extrabold" size={14} color={colors.link}>Registrar</Txt>
                </Tap>
              ) : null}
            </View>
          ) : null}

          {n ? (
            <Rise index={1} style={s.listCard}>
              {batch.map((a, i) => (
                <View key={a.id} style={[s.listRow, i < n - 1 && { borderBottomWidth: 1, borderBottomColor: colors.divider }]}>
                  <EarTag code={a.tagVisual} size={30} tone={tagTone(a.sex)} />
                  <Txt w="bold" size={15} style={{ flex: 1 }}>{animalLabel(a)}</Txt>
                  <Tap accessibilityRole="button" accessibilityLabel={`Quitar ${animalLabel(a)}`} hitSlop={8} onPress={() => onRemove(a.id)} style={s.remove}>
                    <Icon name="x" color={colors.textMuted} size={18} width={2.4} />
                  </Tap>
                </View>
              ))}
            </Rise>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <View style={[s.dot, { backgroundColor: colors.hint }]} />
            <Txt size={12} color={colors.textMuted}>Al registrar se guarda en el celular · se sube al tener señal</Txt>
          </View>
        </View>
      </ScrollView>

      {canEdit ? (
        <View style={[s.nextWrap, { bottom: bottom + 8 }]}>
          <Tap accessibilityRole="button" accessibilityLabel={n ? `Registrar a ${plural(n, "este animal", "los animales")}` : "Primero lee un arete"} disabled={!n} onPress={onRegister}
            style={[s.next, !n && { opacity: 0.45 }]}>
            <View style={s.nextIc}><Icon name="plus" color={colors.selva} size={24} width={2.6} /></View>
            <Txt w="extrabold" size={19} color={colors.onDark}>{n ? `Registrar a ${n === 1 ? "este animal" : `los ${n}`}` : "Lee un arete para empezar"}</Txt>
          </Tap>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  top: { paddingHorizontal: 12, paddingBottom: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  glassBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  count: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.lima, alignItems: "center", justifyContent: "center" },
  stage: { flex: 1, alignItems: "center", justifyContent: "center", gap: 22, paddingHorizontal: 24, paddingVertical: 20 },
  frame: { width: 260, height: 260, borderRadius: radius.xl, alignItems: "center", justifyContent: "center", gap: 12 },
  corner: { position: "absolute", width: 48, height: 48, borderColor: BRIGHT },
  soon: { backgroundColor: colors.signal, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  darkInput: { height: 56, borderRadius: radius.sm, borderWidth: 2, borderColor: BRIGHT, backgroundColor: "rgba(255,255,255,0.06)", color: colors.onDark, fontSize: 24, textAlign: "center", letterSpacing: 2.4 },
  findBtn: { height: 44, borderRadius: 22, backgroundColor: colors.lima, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  status: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(255,255,255,0.08)", paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  sheet: { marginHorizontal: 16, marginBottom: 12, backgroundColor: colors.crema, borderRadius: radius.md, padding: 16, gap: 14 },
  short: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.greenSoft, alignItems: "center", justifyContent: "center" },
  ghostBtn: { height: 48, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.stone, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  greenBtn: { height: 48, borderRadius: radius.sm, backgroundColor: colors.link, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center" },
  readerCard: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.card, borderRadius: radius.xl, paddingLeft: 18, paddingRight: 8, minHeight: 64, borderWidth: 2, borderColor: colors.lima, ...shadow },
  lightInput: { minHeight: 56, fontSize: 22, color: colors.text, letterSpacing: 1 },
  addBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.selva, alignItems: "center", justifyContent: "center" },
  warnRow: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.warnSoft, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 6 },
  action: { flexDirection: "row", alignItems: "center", gap: 16, minHeight: 108, paddingHorizontal: 18, borderRadius: radius.xl },
  actionDark: { backgroundColor: colors.link, shadowColor: colors.link, shadowOpacity: 0.35, shadowRadius: 26, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  actionLight: { backgroundColor: colors.card, ...shadow },
  actionIc: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  listCard: { backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 2, ...shadow },
  listRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, minHeight: 52 },
  remove: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  nextWrap: { position: "absolute", left: 14, right: 14, gap: 8 },
  next: { height: 72, borderRadius: 36, backgroundColor: colors.selva, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12,
    shadowColor: colors.selva, shadowOpacity: 0.35, shadowRadius: 34, shadowOffset: { width: 0, height: 14 }, elevation: 10 },
  nextIc: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.lima, alignItems: "center", justifyContent: "center" },
});
