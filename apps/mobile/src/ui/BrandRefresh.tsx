import { useEffect, useState } from "react";
import { Animated, Easing, RefreshControl, StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { colors } from "@trazagro/shared";
import { Txt } from "./kit";

/** The logo's orbit with its three dots and an ear tag in the middle, spinning while the farm updates. */
function Orbit({ spin }: { spin: Animated.Value }) {
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  return (
    <View style={{ width: 44, height: 44 }}>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate }] }]}>
        <Svg width={44} height={44} viewBox="0 0 44 44">
          <Circle cx={22} cy={22} r={18} fill="none" stroke={colors.pasto} strokeWidth={2} strokeDasharray="3 5" strokeLinecap="round" />
          <Circle cx={22} cy={4} r={3.5} fill={colors.lima} /><Circle cx={4} cy={22} r={3} fill={colors.pasto} /><Circle cx={35} cy={35} r={3} fill={colors.hoja} />
        </Svg>
      </Animated.View>
      <Svg width={44} height={44} viewBox="0 0 44 44" style={StyleSheet.absoluteFill}>
        <Path d="M22 12a3.5 3.5 0 0 1 3.5 3.5V17h3.5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2V19a2 2 0 0 1 2-2h3.5v-1.5A3.5 3.5 0 0 1 22 12z" fill={colors.selva} />
        <Circle cx={22} cy={15.5} r={1.3} fill="#FFFFFF" />
      </Svg>
    </View>
  );
}

/**
 * Pull down from the top to refresh: the phone's own gesture with the brand colors, plus a small orbit animation
 * ("Actualizando tu finca…") while the data reloads.
 */
export function useBrandRefresh(onRefresh: () => Promise<unknown> | void) {
  const [refreshing, setRefreshing] = useState(false);
  const [spin] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!refreshing) return;
    spin.setValue(0);
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [refreshing, spin]);

  async function run() {
    setRefreshing(true);
    const started = Date.now();
    try { await onRefresh(); } finally {
      // Keep the animation visible a moment so it does not just flash.
      setTimeout(() => setRefreshing(false), Math.max(0, 900 - (Date.now() - started)));
    }
  }

  const refreshControl = (
    <RefreshControl refreshing={refreshing} onRefresh={run} tintColor={colors.lima} colors={[colors.selva, colors.pasto]} progressBackgroundColor={colors.crema} title="Actualizando…" titleColor={colors.onDark} />
  );
  const banner = refreshing ? (
    <View style={s.banner} accessibilityLiveRegion="polite" accessibilityLabel="Actualizando tu finca">
      <Orbit spin={spin} />
      <Txt w="bold" size={14} color={colors.selva}>Actualizando tu finca…</Txt>
    </View>
  ) : null;
  return { refreshControl, banner, refreshing };
}

const s = StyleSheet.create({
  banner: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 8, marginHorizontal: 16, marginTop: 8, borderRadius: 22, backgroundColor: colors.limaSoft },
});
