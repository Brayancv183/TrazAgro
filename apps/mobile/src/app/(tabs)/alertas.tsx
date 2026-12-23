import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, farmAlerts, noveltiesFor, plural, shadow, todayDay, type Alert, type AlertLevel, radius } from "@trazagro/shared";
import { markAlertsRead, readAlertIds } from "../../db/campo";
import { loadFarmBundle } from "../../db/repo";
import { useFarm } from "../../lib/farm";
import { useDbQuery } from "../../lib/useDb";
import { Icon, type IconName } from "../../ui/Icon";
import { Empty, Kicker, Sheet, Txt, Wave } from "../../ui/kit";
import { Rise, Tap } from "../../ui/motion";
import { SectionLabel } from "../../ui/campo/parts";
import { TAB_BAR_SPACE } from "../../ui/TabBar";
import { useBrandRefresh } from "../../ui/BrandRefresh";
import { ALERT_KINDS, getAlertsOff, sendByWhatsApp, setAlertsOff, visibleAlerts } from "../../lib/alertPrefs";

/** Card tones from Alertas.dc: urgent ones are red cards, the rest white cards with a tinted icon. */
const TONE: Record<AlertLevel | "plain", { card: string; iconBg: string; icon: string; shadow: boolean }> = {
  alta: { card: colors.dangerSoft, iconBg: colors.urgent, icon: colors.onDark, shadow: false },
  media: { card: colors.card, iconBg: colors.warnSoft, icon: colors.amberText, shadow: true },
  info: { card: colors.card, iconBg: colors.infoSoft, icon: colors.info, shadow: true },
  plain: { card: colors.card, iconBg: colors.sand, icon: colors.text, shadow: true },
};
const GROUPS: { level: AlertLevel; title: string }[] = [
  { level: "alta", title: "Urgente" },
  { level: "media", title: "Pendiente" },
  { level: "info", title: "Cuando puedas" },
];

function iconOf(a: Alert): IconName {
  if (a.id.startsWith("brote")) return "alert";
  if (a.id.startsWith("retiro")) return "drop";
  if (a.id.startsWith("pesaje")) return "scale";
  if (a.id.startsWith("arete") || a.id.startsWith("duplicado")) return "tag";
  if (a.id.startsWith("parto")) return "heart";
  if (a.id.startsWith("cupo")) return "lots";
  if (a.productId) return "box";
  if (a.id === "ica") return "report";
  return "alert";
}

function targetOf(a: Alert): Href | undefined {
  if (a.id.startsWith("brote")) return "/salud";
  if (a.id.startsWith("parto")) return "/reproduccion";
  if (a.animalId) return { pathname: "/animal/[id]", params: { id: a.animalId } };
  if (a.id === "ica") return "/ica";
  if (a.productId) return "/inventario";
  if (a.lotId) return "/lotes";
  return undefined;
}

export default function AlertasScreen() {
  const db = useSQLiteContext();
  const { farm, can } = useFarm();
  const farmId = farm?.id ?? "";
  const [config, setConfig] = useState(false);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const today = todayDay();
  const [readNow, setReadNow] = useState<Set<string>>(new Set());
  const { data, reload } = useDbQuery(async (d) => {
    const [bundle, read, off] = await Promise.all([loadFarmBundle(d, farmId), readAlertIds(d, farmId), getAlertsOff(d, farmId)]);
    return { ...bundle, read, off };
  }, [farmId]);
  const { scrollProps, overlay } = useBrandRefresh(async () => reload());
  const all = data?.farm ? farmAlerts(data.animals, data.events, data.products, noveltiesFor(data.farm, data.animals, data.events, today), today, data.lots) : [];
  const alerts = data ? visibleAlerts(all, data.off, can) : [];

  async function toggleKind(id: string) {
    if (!data) return;
    const off = new Set(data.off);
    if (off.has(id)) off.delete(id); else off.add(id);
    await setAlertsOff(db, farmId, off);
    reload();
  }

  const summary = () => [`Alertas de ${farm?.name ?? "la finca"} (TrazAgro):`, ...alerts.map((a) => `• ${a.title}: ${a.detail}`)].join("\n");
  const isRead = (a: Alert) => !!data?.read.has(a.id) || readNow.has(a.id);
  const unread = alerts.filter((a) => !isRead(a));

  async function markAll() {
    const ids = alerts.map((a) => a.id);
    setReadNow(new Set(ids));
    await markAlertsRead(db, farmId, ids);
  }

  async function open(a: Alert) {
    setReadNow((cur) => new Set(cur).add(a.id));
    markAlertsRead(db, farmId, [a.id]);
    const to = targetOf(a);
    if (to) router.push(to);
  }

  return (
    <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE }} {...scrollProps}>
      <View style={[s.header, { paddingTop: insets.top + 20 }]}>
        <View style={s.headRow}>
          <View style={{ gap: 2, flex: 1 }}>
            <Kicker>{data ? (unread.length ? `${unread.length} SIN LEER` : "TODO LEÍDO") : " "}</Kicker>
            <Txt w="extrabold" size={31} color={colors.onDark} style={{ letterSpacing: -0.62, lineHeight: 34 }}>Alertas</Txt>
          </View>
          {unread.length ? (
            <Tap accessibilityRole="button" accessibilityLabel="Marcar leídas" onPress={markAll} style={s.markAll}>
              <Txt w="extrabold" size={13} color={colors.lima}>Marcar leídas</Txt>
            </Tap>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Tap accessibilityRole="button" accessibilityLabel="Configurar alertas" onPress={() => setConfig(true)} style={[s.push, { flex: 1 }]}>
            <Icon name="gear" color={colors.link} size={20} />
            <Txt w="bold" size={14} style={{ flex: 1 }}>Configurar</Txt>
          </Tap>
          <Tap accessibilityRole="button" accessibilityLabel="Enviar las alertas por WhatsApp" disabled={!alerts.length} onPress={() => sendByWhatsApp(summary())} style={[s.push, { flex: 1.3 }, !alerts.length && { opacity: 0.5 }]}>
            <Icon name="chat" color={colors.link} size={20} />
            <Txt w="bold" size={14} style={{ flex: 1 }}>Enviar por WhatsApp</Txt>
          </Tap>
        </View>
      </View>
      <Wave height={40} />

      <View style={s.main}>
        {data && !alerts.length ? (
          <Rise index={1}><Empty title="Sin alertas" text="No hay animales en retiro, productos por vencer ni novedades pendientes." /></Rise>
        ) : null}
        {GROUPS.map((g, gi) => {
          const items = alerts.filter((a) => a.level === g.level);
          if (!items.length) return null;
          return (
            <Rise key={g.level} index={gi + 1} style={{ gap: 10 }}>
              <SectionLabel>{`${g.title} · ${items.length}`}</SectionLabel>
              {items.map((a) => {
                const t = TONE[a.productId && a.level !== "alta" ? "plain" : a.level];
                const to = targetOf(a);
                const read = isRead(a);
                return (
                  <View key={a.id} style={[s.card, { backgroundColor: t.card }, t.shadow && shadow]}>
                    {/* The card and the WhatsApp button are siblings: a button inside another one breaks on web. */}
                    <Tap accessibilityRole={to ? "button" : undefined} accessibilityLabel={`${a.title}. ${a.detail}${read ? "" : ". Sin leer"}`}
                      onPress={() => open(a)} style={{ flex: 1, flexDirection: "row", alignItems: "flex-start", gap: 12, minWidth: 0 }}>
                      <View style={[s.ic, { backgroundColor: t.iconBg }]}><Icon name={iconOf(a)} color={t.icon} size={20} /></View>
                      <View style={{ flex: 1, gap: 3, minWidth: 0 }}>
                        <Txt w="extrabold" size={15} style={{ lineHeight: 20 }}>{a.title}</Txt>
                        <Txt size={13} color={colors.textMuted} style={{ lineHeight: 18 }}>{a.detail}</Txt>
                      </View>
                    </Tap>
                    <View style={{ alignItems: "flex-end", gap: 8, paddingTop: 2 }}>
                      <Tap accessibilityRole="button" accessibilityLabel={`Enviar «${a.title}» por WhatsApp`} hitSlop={8} onPress={() => sendByWhatsApp(`${a.title}: ${a.detail} (${farm?.name ?? ""}, TrazAgro)`)}>
                        <Icon name="share" color={colors.textMuted} size={17} />
                      </Tap>
                      {to ? <Icon name="chevron" color={colors.textMuted} size={18} /> : null}
                      {!read ? <View style={s.dot} /> : null}
                    </View>
                  </View>
                );
              })}
            </Rise>
          );
        })}
        {data && alerts.length ? (
          <Txt size={12} color={colors.textMuted} style={{ textAlign: "center" }}>{`Calculadas con tus registros · ${plural(alerts.length, "alerta", "alertas")}${data.off.size ? ` · ${data.off.size} tipos apagados` : ""}`}</Txt>
        ) : null}
      </View>
      <Sheet open={config} onClose={() => setConfig(false)} title="Configurar alertas">
        <View style={{ gap: 8 }}>
          <Txt size={13} color={colors.textMuted}>Apaga las que no te sirven. Las de inventario solo las ve quien maneja el inventario. Los recordatorios en el celular se activan en Ajustes.</Txt>
          {ALERT_KINDS.filter((k) => !k.needs || can(k.needs)).map((k) => {
            const on = !data?.off.has(k.id);
            return (
              <Tap key={k.id} accessibilityRole="switch" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={k.label} onPress={() => toggleKind(k.id)} style={s.kind}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt w="bold" size={15}>{k.label}</Txt>
                  <Txt size={12} color={colors.textMuted}>{k.detail}</Txt>
                </View>
                <View style={[s.track, on && { backgroundColor: colors.selva }]}><View style={[s.knob, on && { transform: [{ translateX: 20 }] }]} /></View>
              </Tap>
            );
          })}
        </View>
      </Sheet>
    </ScrollView>
    {overlay}
    </View>
  );
}

const s = StyleSheet.create({
  header: { backgroundColor: colors.selva, paddingHorizontal: 16, paddingBottom: 6, gap: 14 },
  headRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  markAll: { height: 40, paddingHorizontal: 12, borderRadius: 999, justifyContent: "center" },
  push: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: colors.card, borderRadius: radius.md, ...shadow },
  main: { paddingTop: 16, paddingHorizontal: 16, gap: 16 },
  card: { flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 14, borderRadius: radius.md },
  ic: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.link },
  kind: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 16, backgroundColor: colors.crema },
  track: { width: 46, height: 26, borderRadius: 13, backgroundColor: colors.control, padding: 3 },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: "#FFFFFF" },
});
