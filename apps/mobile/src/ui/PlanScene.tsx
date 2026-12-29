import { useEffect, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, View } from "react-native";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";
import { colors } from "@trazagro/shared";

const native = Platform.OS !== "web";

/** The TrazAgro cow (same drawing as the shared-link pages), happy: eyes closed in a smile, rosy cheeks. */
function Cow({ size = 96 }: { size?: number }) {
  return (
    <Svg width={size} height={size * 0.9} viewBox="20 0 180 162">
      <Ellipse cx="52" cy="70" rx="24" ry="12" fill="#F2E6D8" transform="rotate(-24 52 70)" />
      <Ellipse cx="168" cy="70" rx="24" ry="12" fill="#F2E6D8" transform="rotate(24 168 70)" />
      <Path d="M78 46 q-8 -22 6 -30" stroke="#C9B79C" strokeWidth={9} fill="none" strokeLinecap="round" />
      <Path d="M142 46 q8 -22 -6 -30" stroke="#C9B79C" strokeWidth={9} fill="none" strokeLinecap="round" />
      <Rect x="62" y="40" width="96" height="110" rx="46" fill="#fff" stroke="#E4DCCD" strokeWidth={3} />
      <Path d="M70 66 q14 -20 34 -10 q-6 22 -30 22 z" fill="#2E2A25" />
      <Path d="M150 104 q-16 6 -14 22 q14 2 18 -10 z" fill="#2E2A25" />
      <Path d="M84 92 q8 -9 16 0" stroke="#1F2A1F" strokeWidth={5} fill="none" strokeLinecap="round" />
      <Path d="M120 92 q8 -9 16 0" stroke="#1F2A1F" strokeWidth={5} fill="none" strokeLinecap="round" />
      <Circle cx="78" cy="106" r="7" fill="#F4C7C3" opacity={0.8} />
      <Circle cx="142" cy="106" r="7" fill="#F4C7C3" opacity={0.8} />
      <Rect x="74" y="114" width="72" height="40" rx="20" fill="#F4C7C3" />
      <Ellipse cx="96" cy="130" rx="5" ry="7" fill="#C98C86" />
      <Ellipse cx="124" cy="130" rx="5" ry="7" fill="#C98C86" />
      <Path d="M100 143 q10 7 20 0" stroke="#C98C86" strokeWidth={4} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

const loop = (v: Animated.Value, duration: number, easing = Easing.inOut(Easing.quad)) =>
  Animated.loop(Animated.sequence([
    Animated.timing(v, { toValue: 1, duration, easing, useNativeDriver: native }),
    Animated.timing(v, { toValue: 0, duration, easing, useNativeDriver: native }),
  ]));

/**
 * Little animated scene at the top of the plan window. "limit": the cow hops next to three bars that grow like steps,
 * with an arrow going up (time to go up a level). "gift": the cow next to a present whose lid keeps popping open.
 */
export function PlanScene({ kind }: { kind: "limit" | "gift" }) {
  const [hop] = useState(() => new Animated.Value(0));
  const [arrow] = useState(() => new Animated.Value(0));
  const [bars] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  const [twinkle] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const anims = [
      loop(hop, 420, Easing.out(Easing.quad)),
      Animated.loop(Animated.timing(arrow, { toValue: 1, duration: 1400, easing: Easing.out(Easing.cubic), useNativeDriver: native })),
      loop(twinkle, 700),
      Animated.stagger(180, bars.map((b) => Animated.spring(b, { toValue: 1, useNativeDriver: false, speed: 8, bounciness: 10 }))),
    ];
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [hop, arrow, bars, twinkle]);

  const sparkle = (x: number, y: number, s: number, delay: 0 | 1) => (
    <Animated.View key={`${x}-${y}`} style={[st.abs, { left: x, top: y, opacity: delay ? twinkle : twinkle.interpolate({ inputRange: [0, 1], outputRange: [1, 0.2] }),
      transform: [{ scale: twinkle.interpolate({ inputRange: [0, 1], outputRange: delay ? [0.6, 1.1] : [1.1, 0.6] }) }] }]}>
      <Svg width={s} height={s} viewBox="0 0 20 20"><Path d="M10 0 L12.5 7.5 L20 10 L12.5 12.5 L10 20 L7.5 12.5 L0 10 L7.5 7.5 Z" fill={colors.signal} /></Svg>
    </Animated.View>
  );

  return (
    <View style={st.scene} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* Rolling hill */}
      <Svg style={st.hill} width="100%" height={56} viewBox="0 0 400 56" preserveAspectRatio="none">
        <Path d="M0 30 Q100 0 200 22 T400 18 V56 H0 Z" fill={colors.pasto} opacity={0.35} />
        <Path d="M0 40 Q120 18 230 36 T400 30 V56 H0 Z" fill={colors.pasto} opacity={0.6} />
      </Svg>

      <View style={st.row}>
        {/* The cow hops and squashes a little when it lands */}
        <View style={{ alignItems: "center" }}>
          <Animated.View style={{ transform: [
            { translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -16] }) },
            { rotate: hop.interpolate({ inputRange: [0, 1], outputRange: ["-4deg", "4deg"] }) },
          ] }}>
            <Cow size={112} />
          </Animated.View>
          <Animated.View style={[st.shadow, { transform: [{ scaleX: hop.interpolate({ inputRange: [0, 1], outputRange: [1, 0.65] }) }],
            opacity: hop.interpolate({ inputRange: [0, 1], outputRange: [0.22, 0.1] }) }]} />
        </View>

        {kind === "limit" ? (
          <View style={st.steps}>
            {bars.map((b, i) => (
              <Animated.View key={i} style={[st.bar, {
                height: b.interpolate({ inputRange: [0, 1], outputRange: [4, 30 + i * 26] }),
                backgroundColor: i === 2 ? colors.selva : i === 1 ? colors.pasto : colors.lima,
              }]} />
            ))}
            <Animated.View style={[st.arrow, {
              opacity: arrow.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 1, 1, 0] }),
              transform: [{ translateY: arrow.interpolate({ inputRange: [0, 1], outputRange: [14, -10] }) }],
            }]}>
              <Svg width={30} height={30} viewBox="0 0 24 24"><Path d="M12 20 V5 M5 11 L12 4 L19 11" stroke={colors.selva} strokeWidth={3.2} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>
            </Animated.View>
          </View>
        ) : (
          <View style={st.gift}>
            <Animated.View style={{ transform: [
              { translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -12] }) },
              { rotate: hop.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-12deg"] }) },
            ] }}>
              <Svg width={74} height={20} viewBox="0 0 74 20"><Rect x="0" y="4" width="74" height="16" rx="4" fill={colors.rosa} /><Rect x="31" y="4" width="12" height="16" fill={colors.signal} />
                <Path d="M37 4 q-14 -12 -16 0 M37 4 q14 -12 16 0" stroke={colors.signal} strokeWidth={4} fill="none" strokeLinecap="round" /></Svg>
            </Animated.View>
            <Svg width={66} height={50} viewBox="0 0 66 50"><Rect x="0" y="0" width="66" height="50" rx="6" fill={colors.rosa} opacity={0.9} /><Rect x="27" y="0" width="12" height="50" fill={colors.signal} /></Svg>
          </View>
        )}
      </View>

      {sparkle(28, 22, 16, 0)}
      {sparkle(282, 16, 20, 1)}
      {sparkle(240, 70, 12, 0)}
      {sparkle(70, 8, 11, 1)}
    </View>
  );
}

const st = StyleSheet.create({
  scene: { height: 160, backgroundColor: colors.limaSoft, overflow: "hidden", justifyContent: "flex-end" },
  hill: { position: "absolute", left: 0, right: 0, bottom: 0 },
  row: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 26, paddingBottom: 14 },
  shadow: { width: 64, height: 10, borderRadius: 5, backgroundColor: "#1B5E20", marginTop: -4 },
  steps: { flexDirection: "row", alignItems: "flex-end", gap: 7, height: 120, paddingBottom: 6 },
  bar: { width: 20, borderRadius: 6 },
  arrow: { position: "absolute", right: -30, top: 4 },
  gift: { alignItems: "center", paddingBottom: 6 },
  abs: { position: "absolute" },
});
