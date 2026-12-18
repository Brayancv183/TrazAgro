import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { colors } from "@trazagro/shared";

const TAG = "M22 12a3.5 3.5 0 0 1 3.5 3.5V17h3.5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2V19a2 2 0 0 1 2-2h3.5v-1.5A3.5 3.5 0 0 1 22 12z";

/**
 * Brand loading mark in place of the system spinner: the ear tag inside the logo's dotted orbit, the orbit turning
 * (the same mark as the pull-to-refresh). `tone="dark"` is for the green header or a dark cover.
 */
export function BrandLoader({ size = 56, tone = "light", label = "Cargando" }: { size?: number; tone?: "light" | "dark"; label?: string }) {
  const [spin] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((still) => {
      if (!alive || still) return;
      loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }));
      loop.start();
    });
    return () => { alive = false; loop?.stop(); };
  }, [spin]);
  const dark = tone === "dark";
  const ring = dark ? colors.lima : colors.pasto;
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const k = size / 52;
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} style={{ width: size, height: size }}>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate }] }]}>
        <Svg width={size} height={size} viewBox="0 0 52 52">
          <Circle cx={26} cy={26} r={21} fill="none" stroke={ring} strokeOpacity={0.6} strokeWidth={2} strokeDasharray="3 6" strokeLinecap="round" />
        </Svg>
        <View style={[s.dot, { width: 8 * k, height: 8 * k, borderRadius: 4 * k, top: 1 * k, left: 22 * k, backgroundColor: dark ? colors.lima : colors.selva }]} />
        <View style={[s.dot, { width: 8 * k, height: 8 * k, borderRadius: 4 * k, top: 37 * k, left: 4 * k, backgroundColor: colors.pasto }]} />
        <View style={[s.dot, { width: 8 * k, height: 8 * k, borderRadius: 4 * k, top: 37 * k, left: 40 * k, backgroundColor: dark ? colors.onDark : colors.lima }]} />
      </Animated.View>
      <Svg width={size} height={size} viewBox="-4 -4 52 52" style={StyleSheet.absoluteFill}>
        <Path d={TAG} fill={dark ? colors.crema : colors.selva} />
        <Circle cx={22} cy={15.5} r={1.4} fill={dark ? colors.selva : colors.crema} />
        <Path d="M17 23.5h10M17 27.5h6" stroke={dark ? colors.pasto : colors.lima} strokeWidth={1.8} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

const s = StyleSheet.create({ dot: { position: "absolute" } });
