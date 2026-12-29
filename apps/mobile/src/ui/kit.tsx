import { useEffect, useState, type ReactNode } from "react";
import { Animated, Dimensions, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { colors, fonts, radius, shadow } from "@trazagro/shared";
import { Icon, type IconName } from "./Icon";
import { EASE, Tap } from "./motion";
import { MAX_FONT_SCALE, useScale } from "./scale";
import { useDesktop } from "./web/desktop";

type Weight = keyof typeof fonts;

/**
 * App text. Sizes are the mockup sizes for a 390 px phone; `useScale` adapts them to the screen width and to
 * the phone's font-size setting (capped), together with any lineHeight / letterSpacing / fontSize in `style`,
 * so big titles don't break words and lines don't get clipped.
 */
export function Txt({ children, w = "regular", size = 15, color = colors.text, style, numberOfLines }: {
  children: ReactNode; w?: Weight; size?: number; color?: string; style?: StyleProp<TextStyle>; numberOfLines?: number;
}) {
  const k = useScale().text;
  const flat = StyleSheet.flatten(style) ?? {};
  const fontSize = (flat.fontSize ?? size) * k;
  const scaled: TextStyle = {
    fontSize,
    ...(typeof flat.lineHeight === "number" ? { lineHeight: Math.max(flat.lineHeight * k, fontSize * 1.05) } : null),
    ...(typeof flat.letterSpacing === "number" ? { letterSpacing: flat.letterSpacing * k } : null),
  };
  return (
    <Text allowFontScaling={false} numberOfLines={numberOfLines} style={[{ fontFamily: fonts[w], color }, flat, scaled]}>{children}</Text>
  );
}

/** Small uppercase label with wide tracking; the tracking tightens on narrow phones so it stays on one line. */
export function Kicker({ children, color = colors.lima }: { children: ReactNode; color?: string }) {
  const { narrow } = useScale();
  return <Txt w="semibold" size={11} color={color} style={{ letterSpacing: narrow ? 1.2 : 2.4 }}>{children}</Txt>;
}

/** The grass wave under every green header: pasto band over the cream page. */
export function Wave({ height = 44, style }: { height?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ backgroundColor: colors.selva, height, marginTop: -1, overflow: "hidden" }, style]}>
      <Svg width="100%" height={height + 1} viewBox="0 0 390 56" preserveAspectRatio="none" style={{ position: "absolute", top: 0, left: 0 }}>
        <Path d="M0 56V26C70 2 150 6 220 28s120 26 170 2v26z" fill={colors.pasto} />
        <Path d="M0 56V40C90 16 170 22 250 40s110 14 140 4v12z" fill={colors.crema} />
      </Svg>
    </View>
  );
}

/** Round 46 px glass button for the green header (back, share, edit...). */
export function HeaderButton({ icon, label, onPress, size = 46 }: { icon: IconName; label: string; onPress: () => void; size?: number }) {
  return (
    <Tap accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: colors.glassLine, alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} color={colors.onDark} size={22} />
    </Tap>
  );
}

/**
 * Green header from the mockups: 11 px lima kicker with wide tracking, 32 px extrabold title (an optional
 * `accent` part in lima, like "Animales 48"), optional back button / right slot, then the grass wave.
 */
export function GreenHeader({ kicker, title, accent, back, right, children, waveHeight = 44 }: {
  kicker?: string; title: string; accent?: string; back?: boolean; right?: ReactNode; children?: ReactNode; waveHeight?: number;
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View>
      <View style={[s.header, { paddingTop: insets.top + 18 }]}>
        {back || right ? (
          <View style={s.headerTop}>
            {back ? <HeaderButton icon="back" label="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} /> : <View />}
            {right}
          </View>
        ) : null}
        {kicker ? <Kicker>{kicker}</Kicker> : null}
        <Txt w="extrabold" size={32} color={colors.onDark} style={{ letterSpacing: -0.64, lineHeight: 36 }}>
          {title}{accent ? <Txt w="extrabold" size={32} color={colors.lima}>{` ${accent}`}</Txt> : null}
        </Txt>
        {children}
      </View>
      <Wave height={waveHeight} />
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

/** Ear tag from the mockups: tag silhouette with its hole, last 3 digits in white. Green for females, brown for males. */
export function EarTag({ code, tone = colors.link, size: base = 40 }: { code?: string; tone?: string; size?: number }) {
  const label = code ? code.slice(-3) : "-";
  // Grows and shrinks with the text next to it, so a list row keeps the same proportions on every phone.
  const size = base * useScale().text;
  const h = size * 1.15;
  return (
    <View style={{ width: size, height: h }} accessibilityLabel={code ? `Arete ${code}` : "Sin arete"}>
      <Svg width={size} height={h} viewBox="0 0 40 46">
        <Path d="M20 2a7 7 0 0 1 7 7v3h7a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4h7V9a7 7 0 0 1 7-7z" fill={tone} />
        <Circle cx={20} cy={9} r={2.6} fill="#FFFFFF" />
      </Svg>
      <Txt w="extrabold" size={Math.round(base * 0.3)} color={tone === colors.lima ? colors.selva : colors.onDark} style={{ position: "absolute", left: 0, right: 0, top: h * 0.42, textAlign: "center" }}>{label}</Txt>
    </View>
  );
}

/** Ear-tag color by sex, as in the mockups. */
export const tagTone = (sex?: string) => (sex === "macho" ? colors.tierra : colors.link);

/** Filter / choice chip: 38 px pill; selected = selva with white text, idle = white with a hairline. */
export function Chip({ label, active, onPress, tone }: { label: string; active?: boolean; onPress?: () => void; tone?: { bg: string; fg: string } }) {
  const bg = tone ? tone.bg : active ? colors.selva : colors.card;
  const fg = tone ? tone.fg : active ? colors.onDark : colors.text;
  const body = <Txt w="semibold" size={14} color={fg}>{label}</Txt>;
  const style = [s.chip, { backgroundColor: bg, borderColor: active || tone ? bg : colors.outline }];
  if (!onPress) return <View style={style}>{body}</View>;
  return (
    <Tap onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }} aria-selected={!!active} style={style}>
      {body}
    </Tap>
  );
}

export type PillTone = "warn" | "danger" | "info" | "ok" | "earth" | "muted";
const PILL: Record<PillTone, { bg: string; fg: string }> = {
  warn: { bg: colors.signal, fg: colors.signalText },
  danger: { bg: colors.urgent, fg: colors.onDark },
  info: { bg: colors.infoSoft, fg: colors.info },
  ok: { bg: colors.limaSoft, fg: colors.selva },
  earth: { bg: colors.tierraSoft, fg: colors.tierraDeep },
  muted: { bg: colors.sand, fg: colors.textMuted },
};

/** Small status label (11 px bold pill): "Dias de espera", "RFID", "Prenada"... */
export function Pill({ label, tone = "ok" }: { label: string; tone?: PillTone }) {
  const p = PILL[tone];
  return (
    <View style={{ backgroundColor: p.bg, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, alignSelf: "flex-start" }}>
      <Txt w="bold" size={11} color={p.fg}>{label}</Txt>
    </View>
  );
}

export function Button({ label, onPress, kind = "primary", icon, disabled, style }: {
  label: string; onPress: () => void; kind?: "primary" | "lime" | "soft" | "danger" | "earth" | "ghost"; icon?: IconName; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const pal = {
    primary: [colors.selva, colors.onDark], lime: [colors.lima, colors.selva], soft: [colors.limaSoft, colors.selva],
    danger: [colors.urgent, colors.onDark], earth: [colors.tierra, colors.onDark], ghost: [colors.sand, colors.text],
  }[kind];
  return (
    <Tap accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled}
      style={[s.btn, { backgroundColor: pal[0] }, style]}>
      {icon ? <Icon name={icon} color={pal[1]} size={20} width={2.4} /> : null}
      <Txt w="bold" size={16} color={pal[1]} style={{ flexShrink: 1, textAlign: "center" }}>{label}</Txt>
    </Tap>
  );
}

/**
 * Floating selva action button with a lima "+": round, or extended with a label ("Anotar", "Nuevo"). Sits above the tab bar;
 * on the computer there is no tab bar, so it drops to the corner.
 */
export function Fab({ label, accessibilityLabel, onPress, bottom = 98 }: { label?: string; accessibilityLabel: string; onPress: () => void; bottom?: number }) {
  const desktop = useDesktop();
  return (
    <Tap accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress}
      style={[s.fab, { bottom: desktop ? Math.max(28, bottom - 70) : bottom }, label ? { paddingLeft: 16, paddingRight: 20 } : { width: 58, height: 58, borderRadius: 29 }]}>
      <Icon name="plus" color={colors.lima} size={label ? 22 : 26} width={2.8} />
      {label ? <Txt w="bold" size={16} color={colors.onDark}>{label}</Txt> : null}
    </Tap>
  );
}

export function Banner({ icon, title, text, tone = "warn" }: { icon: IconName; title: string; text?: string; tone?: "warn" | "ok" | "danger" }) {
  const pal = { warn: [colors.warnSoft, colors.warn], ok: [colors.limaSoft, colors.selva], danger: [colors.dangerSoft, colors.danger] }[tone];
  return (
    <View style={[s.banner, { backgroundColor: pal[0] }]}>
      <Icon name={icon} color={pal[1]} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt w="bold" size={15} color={pal[1]}>{title}</Txt>
        {text ? <Txt size={13} color={pal[1]}>{text}</Txt> : null}
      </View>
    </View>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Txt w="semibold" size={14} color={colors.textMuted}>{label}</Txt>
      <TextInput placeholderTextColor={colors.hint} maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityLabel={label} {...props}
        style={[s.input, { fontFamily: fonts.semibold }, props.style]} />
    </View>
  );
}

/** Empty list: an ear tag resting on the grass wave, what is missing, and (when there is one) the action that fills it. */
export function Empty({ title, text, action }: { title: string; text: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ alignItems: "center", paddingHorizontal: 32, paddingVertical: 24, gap: 6 }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={132} height={74} viewBox="0 0 132 74">
        <Path d="M0 74V46C30 30 62 32 92 46s30 14 40 6v22z" fill={colors.limaSoft} />
        <Path d="M0 74V58C34 44 70 48 100 58s24 8 32 4v12z" fill={colors.ring} />
        <Path d="M66 4a8 8 0 0 1 8 8v4h8a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5H50a5 5 0 0 1-5-5V21a5 5 0 0 1 5-5h8v-4a8 8 0 0 1 8-8z" fill={colors.pasto} />
        <Circle cx={66} cy={12} r={3} fill={colors.crema} />
        <Path d="M56 32h20M56 39h12" stroke={colors.crema} strokeWidth={3} strokeLinecap="round" />
      </Svg>
      </View>
      <Txt w="bold" size={17} style={{ textAlign: "center" }}>{title}</Txt>
      <Txt size={14} color={colors.textMuted} style={{ textAlign: "center" }}>{text}</Txt>
      {action ? <Button label={action.label} icon="plus" onPress={action.onPress} style={{ marginTop: 10, alignSelf: "stretch" }} /> : null}
    </View>
  );
}

/** Tappable list row: round icon, title, optional detail and a chevron. */
export function MenuRow({ icon, title, detail, onPress, tone = colors.selva, badge }: {
  icon: IconName; title: string; detail?: string; onPress: () => void; tone?: string; badge?: string;
}) {
  return (
    <Tap accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={s.menuRow}>
      <View style={[s.menuIcon, { backgroundColor: tone === colors.selva ? colors.limaSoft : `${tone}1F` }]}><Icon name={icon} color={tone} size={20} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt w="bold" size={16}>{title}</Txt>
        {detail ? <Txt size={13} color={colors.textMuted}>{detail}</Txt> : null}
      </View>
      {badge ? <View style={s.badge}><Txt w="bold" size={11} color={colors.warn}>{badge}</Txt></View> : null}
      <Icon name="chevron" color={colors.textMuted} size={18} />
    </Tap>
  );
}

/**
 * Bottom sheet from the mockups: white, 30 px top corners, grip, 22 px title with a round close button.
 * The scrim fades in (0.3 s) while the sheet slides up (0.42 s, iOS curve); closing plays it backwards.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const { height: screenH } = useWindowDimensions();
  // On the computer a sheet rising from the bottom of a wide window looks lost: it opens as a centered window instead.
  const desktop = useDesktop();
  const [mounted, setMounted] = useState(open);
  const v = useState(() => new Animated.Value(0))[0];
  const travel = Dimensions.get("window").height;
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open) {
      Animated.timing(v, { toValue: 1, duration: 420, easing: EASE, useNativeDriver: true }).start();
    } else if (mounted) {
      Animated.timing(v, { toValue: 0, duration: 260, easing: EASE, useNativeDriver: true }).start(() => setMounted(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!mounted) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity: v }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Cerrar" />
      </Animated.View>
      <View style={desktop ? s.sheetCenter : StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View accessibilityViewIsModal
        style={[s.sheet, desktop ? [s.sheetDesk, {
          maxHeight: screenH - 80, opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
        }] : {
          // With the keyboard open the sheet sits right on top of it and its content scrolls, so the field being typed in stays visible.
          bottom: keyboard, maxHeight: keyboard ? screenH - keyboard - insets.top - 12 : "92%",
          paddingBottom: keyboard ? 14 : insets.bottom + 28,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [travel, 0] }) }],
        }]}>
        {desktop ? null : <View style={s.grip} />}
        <View style={s.sheetHead}>
          <Txt w="extrabold" size={22} style={{ flex: 1 }}>{title}</Txt>
          <Tap accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} style={s.sheetClose}>
            <Icon name="x" color={colors.text} size={18} width={2.4} />
          </Tap>
        </View>
        {/* Some sheets pull their first line up with a negative margin: the padding keeps it from being clipped. */}
        <ScrollView style={{ flexShrink: 1, marginTop: -12 }} contentContainerStyle={{ paddingTop: 12 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false}>
          {children}
        </ScrollView>
      </Animated.View>
      </View>
    </Modal>
  );
}

/** Height of the on-screen keyboard (0 when hidden). Android apps are edge-to-edge, so the window does not resize by itself. */
export function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return height;
}

const s = StyleSheet.create({
  menuRow: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, padding: 12, minHeight: 64, ...shadow },
  menuIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  badge: { backgroundColor: colors.warnSoft, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "92%", backgroundColor: colors.card, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingTop: 10, paddingHorizontal: 16, gap: 16, shadowColor: colors.selvaDeep, shadowOpacity: 0.2, shadowRadius: 40, shadowOffset: { width: 0, height: -10 }, elevation: 24 },
  sheetDesk: { position: "relative", width: 560, borderRadius: radius.xl, paddingTop: 22, paddingHorizontal: 22, paddingBottom: 24 },
  sheetCenter: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", padding: 40 },
  grip: { alignSelf: "center", width: 44, height: 5, borderRadius: 3, backgroundColor: colors.grip },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  sheetClose: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.sand, alignItems: "center", justifyContent: "center" },
  header: { backgroundColor: colors.selva, paddingHorizontal: 18, paddingBottom: 0, gap: 4 },
  headerTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, ...shadow },
  chip: { height: 38, paddingHorizontal: 16, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  btn: { minHeight: 56, borderRadius: 28, paddingHorizontal: 22, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  fab: { position: "absolute", right: 18, height: 56, borderRadius: 28, backgroundColor: colors.selva, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    borderWidth: 2, borderColor: colors.hoja, shadowColor: colors.selvaDeep, shadowOpacity: 0.35, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 10 },
  banner: { flexDirection: "row", gap: 12, padding: 14, borderRadius: radius.md, alignItems: "flex-start" },
  input: { minHeight: 54, borderRadius: radius.pill, paddingHorizontal: 20, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line, fontSize: 16, color: colors.text },
});
