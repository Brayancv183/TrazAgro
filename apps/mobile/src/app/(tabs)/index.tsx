import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path, Text as SvgText } from "react-native-svg";
import { aftosaCycle, canSeeMoney, colors, farmAlerts, fonts, noveltiesFor, plural, shadow, todayDay, type Alert, type Animal, type Coverage, radius } from "@trazagro/shared";
import { loadFarmBundle } from "../../db/repo";
import { useFarm } from "../../lib/farm";
import { useDbQuery } from "../../lib/useDb";
import { syncStatus } from "../../sync/engine";
import { onAutoSync, syncNow, type AutoSync } from "../../sync/auto";
import { Icon, type IconName } from "../../ui/Icon";
import { Button, EarTag, Empty, Fab, GreenHeader, Kicker, Sheet, Txt, Wave } from "../../ui/kit";
import { Rise, Tap } from "../../ui/motion";
import { useScale } from "../../ui/scale";
import { TAB_BAR_SPACE } from "../../ui/TabBar";
import { CATALOG } from "../../ui/cuenta/catalog";
import { useOffers } from "../../lib/offers";
import { refreshReminders } from "../../lib/notify";
import { useBrandRefresh } from "../../ui/BrandRefresh";
import { getAlertsOff, visibleAlerts } from "../../lib/alertPrefs";
import { IncomingInvites } from "../../ui/IncomingInvites";
import { useDesktop } from "../../ui/web/desktop";
import { HomeBoard } from "../../ui/web/HomeBoard";
import { IncomingTransfers } from "../../ui/IncomingTransfers";
import { TrialCountdown } from "../../ui/TrialCountdown";
import { TINT, type Tint } from "../../ui/finca/parts";

type Backup = { kind: "none" } | { kind: "expired" } | { kind: "syncing" } | { kind: "ok"; pending: number } | { kind: "offline"; pending: number };

/** "¿Qué quieres anotar?" grid (SheetCrear.dc): 3 columns, round icons tinted by kind (see TINT). */
const CREATE: { icon: IconName; label: string; href: Href; tint: Tint; money?: boolean }[] = [
  { icon: "syringe", label: "Vacuna o tratamiento", href: { pathname: "/evento/nuevo", params: { kind: "vacuna" } }, tint: "g" },
  { icon: "scale", label: "Pesaje", href: { pathname: "/evento/nuevo", params: { kind: "pesaje" } }, tint: "g" },
  { icon: "tag", label: "Nuevo animal", href: "/animal/nuevo", tint: "g" },
  { icon: "heart", label: "Parto o servicio", href: "/reproduccion", tint: "r" },
  { icon: "move", label: "Mover de lote", href: "/lotes", tint: "g" },
  { icon: "money", label: "Gasto o ingreso", href: "/costos", tint: "e", money: true },
  { icon: "milk", label: "Leche del día", href: "/leche", tint: "g" },
  { icon: "calendar", label: "Tarea en agenda", href: "/agenda", tint: "g" },
  { icon: "box", label: "Compra de insumo", href: "/inventario", tint: "e" },
  { icon: "store", label: "Comprar en la Tienda", href: "/tienda", tint: "e" },
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

/** Where a route item leads: the animal, the ICA list, the inventory or the alert list. */
function targetOf(a: Alert): Href {
  if (a.id.startsWith("parto")) return "/reproduccion";
  if (a.animalId) return { pathname: "/animal/[id]", params: { id: a.animalId } };
  if (a.id === "ica") return "/ica";
  if (a.productId) return "/inventario";
  if (a.lotId) return "/lotes";
  return "/alertas";
}

export default function InicioScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { farm, farms, role, refresh, selectFarm, can } = useFarm();
  const money = canSeeMoney(role);
  const desktop = useDesktop();
  const [backup, setBackup] = useState<Backup>();
  const [creating, setCreating] = useState(false);
  const [picking, setPicking] = useState(false);
  const today = todayDay();
  const offers = useOffers();
  const { data, reload } = useDbQuery(async (d) => (farm ? loadFarmBundle(d, farm.id) : null), [farm?.id]);
  const { data: alertsOff } = useDbQuery((d) => getAlertsOff(d, farm?.id ?? ""), [farm?.id]);
  const { scrollProps, overlay } = useBrandRefresh(async () => {
    await syncNow(db);
    reload();
    await refresh();
  });

  // Every sync (this screen's, the pull-down or the automatic ones in sync/auto.ts) updates the backup chip.
  useEffect(() => onAutoSync(async (r: AutoSync) => {
    if (r.kind === "none" || r.kind === "expired") return setBackup({ kind: r.kind });
    if (r.kind === "ok" && r.result.pulled) { reload(); refresh(); }
    const { pending } = await syncStatus(db);
    setBackup(r.kind === "ok" ? { kind: "ok", pending } : { kind: "offline", pending });
  }), [db, reload, refresh]);

  // Sync quietly whenever Inicio comes into focus; failures (no signal) just show the pending count.
  useFocusEffect(useCallback(() => {
    refresh();
    // Phone reminders from the agenda (palpar, fin de retiro, vacunas…): rebuilt on each visit, no internet needed.
    refreshReminders(db, true).catch(() => undefined);
    setBackup((b) => (b?.kind === "none" || b?.kind === "expired" ? b : { kind: "syncing" }));
    syncNow(db);
  }, [db, refresh]));

  if (farm === null) {
    return (
      <ScrollView contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE }}>
        <GreenHeader kicker="TRAZAGRO" title="Bienvenido" />
        <Empty title="Todavía no tienes fincas" text="Registra tu finca para empezar a llevar tus animales." />
        <View style={{ paddingHorizontal: 16, gap: 14 }}><IncomingInvites /><Button icon="plus" label="Registrar mi finca" onPress={() => router.push("/finca/nueva")} /></View>
      </ScrollView>
    );
  }

  const active = data?.animals.filter((a) => a.status === "activo") ?? [];
  const byId = new Map<string, Animal>((data?.animals ?? []).map((a) => [a.id, a]));
  // The ring shows the official aftosa cycle (what the ICA checks), not "any vaccine in the last year".
  const cycle = aftosaCycle(data?.animals ?? [], data?.events ?? [], data?.products ?? [], today);
  const alerts = data?.farm ? visibleAlerts(farmAlerts(data.animals, data.events, data.products, noveltiesFor(data.farm, data.animals, data.events, today), today, data.lots), alertsOff ?? new Set(), can) : [];
  const shownAlerts = desktop ? 6 : 3;
  const route = alerts.slice(0, shownAlerts);
  const urgent = alerts.filter((a) => a.level === "alta").length;
  const more = alerts.slice(shownAlerts);

  const signal = !backup ? null
    : backup.kind === "offline" ? { text: `Sin señal · ${backup.pending}`, warn: true }
    : backup.kind === "none" ? { text: "Sin respaldo", warn: true }
    : backup.kind === "expired" ? { text: "Sesión vencida · Entrar", warn: true }
    : backup.kind === "syncing" ? { text: "Guardando en la nube…", warn: false }
    : backup.pending ? { text: `${backup.pending} por subir`, warn: true } : { text: "Respaldado", warn: false };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 80 }} {...scrollProps}>
        <Hero
          farmName={farm?.name ?? ""} municipality={farm?.municipality ?? ""} canSwitch={farms.length > 1} onFarm={() => setPicking(true)}
          alerts={alerts.length} onAlerts={() => router.navigate("/alertas")}
          count={active.length} cycle={cycle} onRing={() => router.push("/salud")}
          demo={!!farm?.isDemo} signal={signal} onSignal={() => router.push("/cuenta")} />

        <View style={desktop && s.board}>
        <View style={[s.main, desktop && { flex: 1 }]}>
          <IncomingInvites />
          <IncomingTransfers onAccepted={reload} />
          {!farm?.isDemo ? <TrialCountdown /> : null}
          <Rise index={1} style={{ gap: 6 }}>
            <View style={s.sectionHead}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Txt w="extrabold" size={20}>Tu ruta de hoy</Txt>
                {urgent ? (
                  <View style={s.urgentPill}><View style={s.legendDot} /><Txt w="bold" size={11} color={colors.urgentText}>{plural(urgent, "urgente", "urgentes")}</Txt></View>
                ) : route.length ? (
                  <View style={[s.urgentPill, { backgroundColor: colors.limaSoft }]}><Txt w="bold" size={11} color={colors.selva}>Sin urgencias</Txt></View>
                ) : null}
              </View>
              <Tap accessibilityRole="link" onPress={() => router.push("/agenda")} style={{ minHeight: 44, justifyContent: "center" }}>
                <Txt w="bold" size={14} color={colors.link}>Agenda</Txt>
              </Tap>
            </View>

            {data && !route.length ? (
              <View style={s.allGood}>
                <View style={s.allGoodIcon}><Icon name="check" color={colors.selva} size={22} width={2.6} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt w="bold" size={16}>Todo al día</Txt>
                  <Txt size={13} color={colors.textMuted}>Sin retiros, vencimientos ni novedades pendientes.</Txt>
                </View>
              </View>
            ) : null}
            {urgent && route.length ? (
              <Txt size={12} color={colors.textMuted}>En rojo lo urgente: animales en retiro, aretes repetidos o productos vencidos.</Txt>
            ) : null}
            <View>
              {route.length > 1 ? <DashedLine /> : null}
              {route.map((a, i) => (
                <RouteItem key={a.id} n={i + 1} alert={a} animal={a.animalId ? byId.get(a.animalId) : undefined} onPress={() => router.push(targetOf(a))} index={i} />
              ))}
            </View>
          </Rise>

          {offers.filter((o) => o.until >= today && o.where.includes("inicio")).slice(0, 1).map((o) => {
            const item = CATALOG.find((c) => c.id === o.productId);
            return (
              <Rise key={o.id} index={5}>
                <Tap accessibilityRole="link" accessibilityLabel={`Oferta: ${o.title}. Ver en la Tienda`} onPress={() => router.push("/tienda")} style={s.offer}>
                  <View style={s.offerPct}><Txt w="extrabold" size={14} color={colors.selva}>{`−${o.pct} %`}</Txt></View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt w="semibold" size={11} color={colors.lima} style={{ letterSpacing: 1.6 }}>OFERTA DE LA TIENDA</Txt>
                    <Txt w="extrabold" size={15} color={colors.onDark} numberOfLines={2}>{o.title}</Txt>
                    {item ? <Txt size={12} color={colors.onDarkMuted} numberOfLines={1}>{o.detail}</Txt> : null}
                  </View>
                  <Icon name="chevron" color={colors.lima} size={20} width={2.4} />
                </Tap>
              </Rise>
            );
          })}

          {more.length ? (
            <Rise index={4}>
              <Tap accessibilityRole="link" accessibilityLabel={`Ver ${plural(more.length, "tarea más", "tareas más")} en Alertas`} onPress={() => router.navigate("/alertas")} style={s.more}>
                <Txt w="bold" size={15} color={colors.link}>{`Ver ${plural(more.length, "tarea más", "tareas más")}`}</Txt>
                <Icon name="chevron" color={colors.link} size={18} width={2.6} />
              </Tap>
            </Rise>
          ) : null}
        </View>
        {desktop && data && farm ? <HomeBoard data={data} farmId={farm.id} showMoney={money} /> : null}
        </View>
      </ScrollView>
      {overlay}

      {role !== "solo_ver" ? <Fab label="Anotar" accessibilityLabel="Anotar un registro" onPress={() => setCreating(true)} /> : null}

      <Sheet open={creating} onClose={() => setCreating(false)} title="¿Qué quieres anotar?">
        <View style={s.grid}>
          {CREATE.filter((c) => money || !c.money).map((c) => (
            <Tap key={c.label} accessibilityRole="button" accessibilityLabel={c.label} style={s.gridItem}
              onPress={() => { setCreating(false); router.push(c.href); }}>
              <View style={[s.gridIcon, { backgroundColor: TINT[c.tint][0] }]}><Icon name={c.icon} color={TINT[c.tint][1]} size={22} /></View>
              <Txt w="extrabold" size={13} style={{ textAlign: "center", lineHeight: 16 }}>{c.label}</Txt>
            </Tap>
          ))}
        </View>
      </Sheet>

      <Sheet open={picking} onClose={() => setPicking(false)} title="Tus fincas">
        <View style={{ gap: 10 }}>
          {farms.map((f) => {
            const on = f.id === farm?.id;
            return (
              <Tap key={f.id} accessibilityRole="button" accessibilityLabel={`Trabajar en ${f.name}`} accessibilityState={{ selected: on }}
                onPress={async () => { setPicking(false); await selectFarm(f.id); }}
                style={[s.farmRow, on && { borderColor: colors.lima, backgroundColor: colors.greenSoft }]}>
                <View style={s.farmIcon}><Icon name="barn" color={colors.selva} size={22} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt w="bold" size={16}>{f.name}</Txt>
                  <Txt size={13} color={colors.textMuted}>{`${f.municipality} · ${plural(f.animalCount, "animal", "animales")}${f.isDemo ? " · prueba" : ""}`}</Txt>
                </View>
                {on ? <Icon name="check" color={colors.selva} size={22} width={2.6} /> : null}
              </Tap>
            );
          })}
          <Button kind="ghost" icon="gear" label="Administrar fincas" onPress={() => { setPicking(false); router.push("/fincas"); }} />
        </View>
      </Sheet>
    </View>
  );
}

/** Green hero from Main.dc: farm selector + bell, greeting, big herd count, status chips and the vaccination ring. */
function Hero({ farmName, municipality, canSwitch, onFarm, alerts, onAlerts, count, cycle, onRing, demo, signal, onSignal }: {
  farmName: string; municipality: string; canSwitch: boolean; onFarm: () => void; alerts: number; onAlerts: () => void;
  count: number; cycle: Coverage; onRing: () => void; demo: boolean; signal: { text: string; warn: boolean } | null; onSignal: () => void;
}) {
  const insets = useSafeAreaInsets();
  // The 33 px count is the biggest text in the app and shares its row with the ring: it follows the screen
  // width but not the phone's font-size setting, so "animales" / "bajo control" never break apart.
  const scale = useScale();
  const heroTitle = (33 * scale.box) / scale.text;
  return (
    <View>
      <View style={[s.hero, { paddingTop: 18 + insets.top }]}>
        <View style={s.heroTop}>
          <Tap accessibilityRole="button" accessibilityLabel={`Finca ${farmName}. Cambiar de finca`} onPress={onFarm} style={{ minHeight: 44, justifyContent: "center" }}>
            <Kicker>{`FINCA · ${municipality.toUpperCase()}`}</Kicker>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Txt w="bold" size={19} color={colors.onDark}>{farmName}</Txt>
              {canSwitch ? <Icon name="down" color={colors.onDark} size={18} width={2.4} /> : null}
            </View>
          </Tap>
          <Tap accessibilityRole="button" accessibilityLabel={`Alertas, ${alerts}`} onPress={onAlerts} style={s.bell}>
            <Icon name="bell" color={colors.onDark} size={22} />
            {alerts ? <View style={s.bellCount}><Txt w="extrabold" size={11} color={colors.selva}>{alerts > 99 ? "99+" : alerts}</Txt></View> : null}
          </Tap>
        </View>

        <View style={s.heroBody}>
          <View style={{ flex: 1, gap: 6 }}>
            <Txt size={15} color={colors.onDarkMuted}>{greeting()}</Txt>
            <Txt w="extrabold" size={heroTitle} color={colors.onDark} style={{ lineHeight: heroTitle + 1, letterSpacing: -0.66 }}>
              {`${count} ${count === 1 ? "animal" : "animales"}\n`}<Txt w="extrabold" size={heroTitle} color={colors.lima}>bajo control</Txt>
            </Txt>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
              {demo ? (
                <View style={s.glassChip}><Icon name="info" color={colors.lima} size={14} width={2.4} /><Txt w="semibold" size={12} color={colors.onDark}>Finca de prueba</Txt></View>
              ) : null}
              {signal ? (
                <Tap accessibilityRole="link" onPress={onSignal} style={signal.warn ? s.signalChip : s.glassChip}>
                  {signal.warn ? null : <Icon name="sync" color={colors.lima} size={14} width={2.4} />}
                  <Txt w={signal.warn ? "bold" : "semibold"} size={12} color={signal.warn ? colors.signalText : colors.onDark}>{signal.text}</Txt>
                </Tap>
              ) : null}
            </View>
          </View>
          <Tap accessibilityRole="link" accessibilityLabel={`${cycle.label}: ${cycle.vaccinated} de ${cycle.total} vacunados`} onPress={onRing}>
            <Ring cycle={cycle} />
          </Tap>
        </View>
      </View>
      <Wave height={50} style={{ paddingTop: 3 }} />
    </View>
  );
}

/** The 146 px vaccination ring with its three lima dots and the location pin. */
function Ring({ cycle }: { cycle: Coverage }) {
  const pct = cycle.total ? (cycle.vaccinated / cycle.total) * 100 : 0;
  const size = Math.round(146 * useScale().box);
  const r = 62;
  const len = 2 * Math.PI * r;
  return (
    <Svg width={size} height={size} viewBox="0 0 160 160">
      <Circle cx={80} cy={80} r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={10} />
      <Circle cx={80} cy={80} r={r} fill="none" stroke={colors.lima} strokeWidth={10} strokeLinecap="round"
        strokeDasharray={`${(len * pct) / 100} ${len}`} transform="rotate(-90 80 80)" />
      <Circle cx={80} cy={18} r={7} fill={colors.lima} stroke={colors.selva} strokeWidth={3} />
      <Circle cx={18} cy={80} r={7} fill={colors.lima} stroke={colors.selva} strokeWidth={3} />
      <Circle cx={124} cy={124} r={7} fill={colors.lima} stroke={colors.selva} strokeWidth={3} />
      <Path d="M136 10c-6 0-10 4.5-10 10 0 7.5 10 16 10 16s10-8.5 10-16c0-5.5-4-10-10-10z" fill="#FFFFFF" />
      <Circle cx={136} cy={20} r={3.5} fill={colors.selva} />
      <SvgText x={80} y={80} textAnchor="middle" fontFamily={fonts.extrabold} fontSize={cycle.total >= 100 ? 24 : 30} fontWeight="800" fill="#FFFFFF">{`${cycle.vaccinated}/${cycle.total}`}</SvgText>
      <SvgText x={80} y={98} textAnchor="middle" fontFamily={fonts.semibold} fontSize={12} fontWeight="600" fill={colors.onDarkMuted}>ciclo de aftosa</SvgText>
      <SvgText x={80} y={114} textAnchor="middle" fontFamily={fonts.semibold} fontSize={11} fontWeight="600" fill={colors.onDarkMuted}>vacunados</SvgText>
    </Svg>
  );
}

/** Dotted pasto line behind the route's numbered nodes. */
function DashedLine() {
  return <View pointerEvents="none" style={s.dash} />;
}

function RouteItem({ n, alert, animal, onPress, index }: { n: number; alert: Alert; animal?: Animal; onPress: () => void; index: number }) {
  const urgent = alert.level === "alta";
  const tone = alert.level === "alta" ? colors.urgent : animal?.sex === "macho" ? colors.tierra : colors.link;
  return (
    <Rise index={index + 2} style={s.routeRow}>
      <View style={[s.node, urgent ? s.nodeUrgent : s.nodeIdle]}>
        <Txt w="extrabold" size={12} color={urgent ? colors.onDark : colors.text}>{n}</Txt>
      </View>
      <Tap accessibilityRole="link" accessibilityLabel={`${alert.title}. ${alert.detail}`} onPress={onPress} style={s.routeCard}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt w="bold" size={16}>{alert.title}</Txt>
          <Txt size={13} color={colors.textMuted} numberOfLines={2}>{alert.detail}</Txt>
        </View>
        {animal ? <EarTag code={animal.tagVisual} tone={tone} size={38} /> : (
          <View style={[s.routeIcon, { backgroundColor: urgent ? colors.dangerSoft : colors.limaSoft }]}>
            <Icon name={alert.productId ? "box" : alert.id === "ica" ? "report" : "alert"} color={urgent ? colors.urgent : colors.selva} size={20} />
          </View>
        )}
      </Tap>
    </Rise>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: colors.selva },
  heroTop: { paddingHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  bell: { width: 46, height: 46, borderRadius: 23, borderWidth: 1.5, borderColor: colors.glassLine, alignItems: "center", justifyContent: "center" },
  bellCount: { position: "absolute", top: -2, right: -2, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: colors.lima, borderWidth: 2, borderColor: colors.selva, alignItems: "center", justifyContent: "center" },
  heroBody: { paddingTop: 8, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 8 },
  glassChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.glass },
  signalChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.signal },
  board: { flexDirection: "row", alignItems: "flex-start" },
  main: { paddingTop: 2, paddingHorizontal: 16, gap: 14 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  urgentPill: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: colors.dangerSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  legendDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.urgent },
  offer: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: colors.tierra },
  offerPct: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.lima, alignItems: "center", justifyContent: "center" },
  allGood: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.md, backgroundColor: colors.card, ...shadow },
  allGoodIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.limaSoft, alignItems: "center", justifyContent: "center" },
  dash: { position: "absolute", left: 21, top: 26, bottom: 26, width: 0, borderLeftWidth: 2, borderStyle: "dashed", borderColor: colors.pasto },
  routeRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 5 },
  node: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", zIndex: 1 },
  nodeUrgent: { backgroundColor: colors.urgent, borderWidth: 5, borderColor: colors.dangerSoft },
  nodeIdle: { backgroundColor: colors.card, borderWidth: 2, borderColor: colors.ring },
  routeCard: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, paddingLeft: 14, paddingRight: 12, backgroundColor: colors.card, borderRadius: radius.md, ...shadow },
  routeIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  more: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 44, alignSelf: "center", paddingHorizontal: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  gridItem: { width: "31%", flexGrow: 1, alignItems: "center", gap: 8, paddingVertical: 14, paddingHorizontal: 6, borderRadius: radius.md, backgroundColor: colors.crema },
  gridIcon: { width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" },
  farmRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.crema, borderWidth: 2, borderColor: "transparent" },
  farmIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
});
