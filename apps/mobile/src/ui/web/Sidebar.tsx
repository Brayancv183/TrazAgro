import { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View, type PressableStateCallbackType } from "react-native";
import { usePathname, useRouter, type Href } from "expo-router";
import { canSeeMoney, colors, fonts, radius } from "@trazagro/shared";
import { useFarm } from "../../lib/farm";
import type { Session } from "../../lib/session";
import { Icon, type IconName } from "../Icon";
import { Txt } from "../kit";
import { SIDEBAR_WIDTH } from "./desktop";

interface Item { icon: IconName; label: string; href: Href; path: string; money?: boolean; badge?: string }

/**
 * Computer menu. Same modules as the phone's tab bar and "Módulos" screen, grouped for office work.
 * "Escanear arete" is left out: a computer has no camera in the corral, so ear tags are searched in Animales.
 */
const GROUPS: { title?: string; items: Item[] }[] = [
  {
    items: [
      { icon: "home", label: "Inicio", href: "/", path: "/" },
      { icon: "tag", label: "Animales", href: "/animales", path: "/animales" },
      { icon: "bell", label: "Alertas", href: "/alertas", path: "/alertas" },
      { icon: "calendar", label: "Agenda", href: "/agenda", path: "/agenda" },
    ],
  },
  {
    title: "Registrar",
    items: [
      { icon: "syringe", label: "Vacuna o tratamiento", href: { pathname: "/evento/nuevo", params: { kind: "vacuna" } }, path: "/evento" },
      { icon: "scale", label: "Pesajes", href: "/pesajes", path: "/pesajes" },
      { icon: "heart", label: "Reproducción", href: "/reproduccion", path: "/reproduccion" },
      { icon: "milk", label: "Leche", href: "/leche", path: "/leche" },
      { icon: "drop", label: "Salud y retiros", href: "/salud", path: "/salud" },
    ],
  },
  {
    title: "Mi negocio",
    items: [
      { icon: "chart", label: "Métricas", href: "/metricas", path: "/metricas", money: true },
      { icon: "money", label: "Costos", href: "/costos", path: "/costos", money: true },
      { icon: "report", label: "Reportes", href: "/reportes", path: "/reportes" },
      { icon: "note", label: "Reporte ICA", href: "/ica", path: "/ica" },
      { icon: "box", label: "Inventario", href: "/inventario", path: "/inventario" },
    ],
  },
  {
    title: "Mi finca",
    items: [
      { icon: "layers", label: "Lotes", href: "/lotes", path: "/lotes" },
      { icon: "map", label: "Mapa", href: "/mapa", path: "/mapa", badge: "Pronto" },
      { icon: "camera", label: "Fotos", href: "/fotos", path: "/fotos" },
      { icon: "users", label: "Usuarios", href: "/equipo", path: "/equipo" },
    ],
  },
  {
    title: "Más",
    items: [
      { icon: "chat", label: "VetConecta", href: "/vetconecta", path: "/vetconecta", badge: "Beta" },
      { icon: "store", label: "Tienda", href: "/tienda", path: "/tienda" },
      { icon: "star", label: "Suscripción", href: "/suscripcion", path: "/suscripcion" },
      { icon: "send", label: "Invita a un vecino", href: "/invitar", path: "/invitar" },
      { icon: "gear", label: "Ajustes", href: "/ajustes", path: "/ajustes" },
    ],
  },
];

/** Which menu item a screen belongs to: the animal pages light up "Animales", and so on. */
function isActive(item: Item, pathname: string) {
  if (item.path === "/") return pathname === "/";
  if (item.path === "/animales") return pathname === "/animales" || pathname.startsWith("/animal/") || pathname === "/escanear";
  return pathname === item.path || pathname.startsWith(item.path + "/");
}

/** react-native-web adds `hovered` to Pressable's state; the native types only know `pressed`. */
type WebState = PressableStateCallbackType & { hovered?: boolean };

export function Sidebar({ session }: { session: Session | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const { farm, farms, role, selectFarm } = useFarm();
  const money = canSeeMoney(role);
  const [picking, setPicking] = useState(false);
  const name = session?.user.fullName || formatPhone(session?.user.phone ?? "");

  return (
    <View style={s.side} accessibilityRole="navigation" accessibilityLabel="Menú principal">
      <View style={s.brand}>
        <Image source={require("../../../assets/web/icono.png")} style={{ width: 38, height: 38, borderRadius: 10 }} accessibilityLabel="" />
        <Txt w="extrabold" size={22} color={colors.onDark}>Traz<Txt w="extrabold" size={22} color={colors.lima}>Agro</Txt></Txt>
      </View>

      {/* Farm picker: the farm everything on screen belongs to. */}
      <View style={{ paddingHorizontal: 14, paddingBottom: 6 }}>
        <Pressable onPress={() => setPicking((v) => !v)} accessibilityRole="button" accessibilityLabel={`Finca: ${farm?.name ?? "sin finca"}. Cambiar de finca`}
          accessibilityState={{ expanded: picking }}
          style={(st: WebState) => [s.farm, st.hovered && { backgroundColor: "rgba(255,255,255,.14)" }]}>
          <View style={s.farmIcon}><Icon name="barn" color={colors.selva} size={18} width={2.2} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt size={11} color={colors.onDarkMuted}>Finca</Txt>
            <Txt w="bold" size={15} color={colors.onDark} numberOfLines={1}>{farm?.name ?? "Sin finca"}</Txt>
          </View>
          <Icon name={picking ? "up" : "down"} color={colors.onDarkMuted} size={18} />
        </Pressable>
        {picking ? (
          <View style={s.farmList}>
            {farms.map((f) => (
              <Pressable key={f.id} onPress={async () => { setPicking(false); await selectFarm(f.id); }} accessibilityRole="button"
                style={(st: WebState) => [s.farmRow, st.hovered && { backgroundColor: colors.greenSoft }]}>
                <Txt w={f.id === farm?.id ? "bold" : "medium"} size={14} color={colors.text} numberOfLines={1} style={{ flex: 1 }}>{f.name}</Txt>
                {f.id === farm?.id ? <Icon name="check" color={colors.selva} size={16} width={2.4} /> : null}
              </Pressable>
            ))}
            <Pressable onPress={() => { setPicking(false); router.navigate("/fincas"); }} accessibilityRole="button"
              style={(st: WebState) => [s.farmRow, { borderTopWidth: 1, borderTopColor: colors.line }, st.hovered && { backgroundColor: colors.greenSoft }]}>
              <Icon name="gear" color={colors.selva} size={16} />
              <Txt w="bold" size={14} color={colors.selva}>Administrar fincas</Txt>
            </Pressable>
          </View>
        ) : null}
      </View>

      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 16 }}>
        {GROUPS.map((g, gi) => {
          const items = g.items.filter((i) => money || !i.money);
          if (!items.length) return null;
          return (
            <View key={gi} style={{ marginTop: g.title ? 18 : 10 }}>
              {g.title ? <Txt w="bold" size={11} color={colors.onDarkMuted} style={s.groupTitle}>{g.title.toUpperCase()}</Txt> : null}
              {items.map((i) => {
                const on = isActive(i, pathname);
                return (
                  <Pressable key={i.label} onPress={() => router.navigate(i.href)} accessibilityRole="link" accessibilityLabel={i.label}
                    aria-current={on ? "page" : undefined}
                    style={(st: WebState) => [s.item, on ? s.itemOn : st.hovered && s.itemHover]}>
                    <Icon name={i.icon} color={on ? colors.selva : colors.onDarkMuted} size={19} width={2.1} />
                    <Txt w={on ? "bold" : "medium"} size={15} color={on ? colors.selva : colors.onDark} numberOfLines={1} style={{ flex: 1 }}>{i.label}</Txt>
                    {i.badge ? (
                      <View style={[s.badge, on && { backgroundColor: colors.selva }]}>
                        <Txt w="bold" size={10} color={on ? colors.lima : colors.onDarkMuted}>{i.badge}</Txt>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          );
        })}
      </ScrollView>

      {/* Who is signed in. Opens the account and backup screen (sign out is there). */}
      <Pressable onPress={() => router.navigate("/cuenta")} accessibilityRole="link" accessibilityLabel="Mi cuenta y respaldo"
        style={(st: WebState) => [s.user, (pathname === "/cuenta" || st.hovered) && { backgroundColor: "rgba(255,255,255,.1)" }]}>
        <View style={s.avatar}><Icon name="user" color={colors.selva} size={18} width={2.2} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt w="bold" size={14} color={colors.onDark} numberOfLines={1}>{name || "Mi cuenta"}</Txt>
          <Txt size={12} color={colors.onDarkMuted} numberOfLines={1}>Cuenta y respaldo</Txt>
        </View>
        <Icon name="chevron" color={colors.onDarkMuted} size={18} />
      </Pressable>
    </View>
  );
}

function formatPhone(p: string) {
  const d = p.replace(/^\+57/, "");
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : d;
}

const s = StyleSheet.create({
  side: { width: SIDEBAR_WIDTH, backgroundColor: colors.selva, paddingTop: 20 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 22, paddingBottom: 18 },
  farm: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 16, backgroundColor: "rgba(255,255,255,.08)", borderWidth: 1, borderColor: "rgba(255,255,255,.12)" },
  farmIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.lima, alignItems: "center", justifyContent: "center" },
  farmList: { marginTop: 6, backgroundColor: colors.card, borderRadius: radius.sm, overflow: "hidden", paddingVertical: 4 },
  farmRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  groupTitle: { letterSpacing: 1.1, paddingHorizontal: 12, marginBottom: 4, fontFamily: fonts.bold },
  item: { flexDirection: "row", alignItems: "center", gap: 12, height: 40, paddingHorizontal: 12, borderRadius: 12 },
  itemHover: { backgroundColor: "rgba(255,255,255,.08)" },
  itemOn: { backgroundColor: colors.lima },
  badge: { backgroundColor: "rgba(255,255,255,.12)", borderRadius: 99, paddingHorizontal: 7, paddingVertical: 2 },
  user: { flexDirection: "row", alignItems: "center", gap: 10, margin: 12, padding: 10, borderRadius: 16, borderTopWidth: 0 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.lima, alignItems: "center", justifyContent: "center" },
});
