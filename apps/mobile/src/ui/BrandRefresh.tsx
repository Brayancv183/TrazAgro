import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, RefreshControl, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@trazagro/shared";
import { Txt } from "./kit";

/** How far (px) the user pulls before letting go refreshes. */
const ARM = 72;
/** Green backdrop that fills the gap above the header while pulling (iOS bounce). */
const BACK = 240;

type Phase = "idle" | "pulling" | "armed" | "refreshing" | "done";

const TAG = "M22 12a3.5 3.5 0 0 1 3.5 3.5V17h3.5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2V19a2 2 0 0 1 2-2h3.5v-1.5A3.5 3.5 0 0 1 22 12z";

/**
 * The brand mark in motion: an ear tag hanging from a string inside the logo's orbit. While pulling, the three
 * orbit dots light up one by one and the ring turns with the finger; refreshing swings the tag like a pendulum
 * while the orbit spins; at the end the tag shows a check.
 */
function TagOrbit({ pull, spin, swing, phase }: { pull: Animated.Value; spin: Animated.Value; swing: Animated.Value; phase: Phase }) {
  const busy = phase === "refreshing" || phase === "done";
  const ring = busy
    ? spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] })
    : pull.interpolate({ inputRange: [0, ARM * 2], outputRange: ["-90deg", "270deg"], extrapolate: "clamp" });
  const dot = (i: number) => (busy ? 1 : pull.interpolate({ inputRange: [16 + i * 18, 30 + i * 18], outputRange: [0.15, 1], extrapolate: "clamp" }));
  const tagScale = busy ? 1 : pull.interpolate({ inputRange: [0, ARM - 8, ARM, ARM + 12], outputRange: [0.55, 1, 1.18, 1], extrapolate: "clamp" });
  const tagRotate = busy ? swing.interpolate({ inputRange: [-1, 1], outputRange: ["-16deg", "16deg"] }) : "0deg";
  return (
    <View style={{ width: 52, height: 52 }}>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: ring }] }]}>
        <Svg width={52} height={52} viewBox="0 0 52 52">
          <Circle cx={26} cy={26} r={21} fill="none" stroke={colors.lima} strokeOpacity={0.55} strokeWidth={2} strokeDasharray="3 6" strokeLinecap="round" />
        </Svg>
        <Animated.View style={[s.dot, { top: 1, left: 22, backgroundColor: colors.lima, opacity: dot(0) }]} />
        <Animated.View style={[s.dot, { top: 37, left: 4, backgroundColor: colors.pasto, opacity: dot(1) }]} />
        <Animated.View style={[s.dot, { top: 37, left: 40, backgroundColor: "#FFFFFF", opacity: dot(2) }]} />
      </Animated.View>
      {/* The tag hangs from its hole: rotate around the top of the tag. */}
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: -12 }, { rotate: tagRotate }, { translateY: 12 }, { scale: tagScale }] }]}>
        <Svg width={52} height={52} viewBox="-4 -4 52 52">
          <Path d="M22 -4V12" stroke={colors.lima} strokeWidth={1.4} />
          <Path d={TAG} fill={colors.crema} />
          <Circle cx={22} cy={15.5} r={1.4} fill={colors.selva} />
          {phase === "done"
            ? <Path d="M17.5 24.5l3 3 6-6.5" fill="none" stroke={colors.hoja} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
            : <Path d="M17 23.5h10M17 27.5h6" stroke={colors.pasto} strokeWidth={1.8} strokeLinecap="round" />}
        </Svg>
      </Animated.View>
    </View>
  );
}

const LABEL: Record<Phase, string> = {
  idle: "", pulling: "Desliza para actualizar", armed: "Suelta para actualizar", refreshing: "Actualizando tu finca…", done: "Tu finca está al día",
};

/**
 * Pull down from the top to refresh, shown in the green header where the finger drags. On iOS the tag drops into
 * the gap the bounce opens and follows the finger; on Android the phone's own circle (brand colors, inside the
 * header) follows the finger and the tag drops in when it refreshes. Screens spread `scrollProps` on their
 * ScrollView/FlatList and render `overlay` after it, inside a `flex: 1` View.
 */
export function useBrandRefresh(onRefresh: () => Promise<unknown> | void) {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>("idle");
  const phaseRef = useRef<Phase>("idle");
  const [pull] = useState(() => new Animated.Value(0));
  const [spin] = useState(() => new Animated.Value(0));
  const [swing] = useState(() => new Animated.Value(0));
  const [drop] = useState(() => new Animated.Value(0));
  const ios = Platform.OS === "ios";

  const go = (p: Phase) => { phaseRef.current = p; setPhase(p); };

  // Spin the orbit and swing the tag while refreshing.
  useEffect(() => {
    if (phase !== "refreshing") return;
    spin.setValue(0);
    swing.setValue(0);
    const a = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }));
    const b = Animated.loop(Animated.sequence([
      Animated.timing(swing, { toValue: 1, duration: 380, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(swing, { toValue: -1, duration: 760, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(swing, { toValue: 0, duration: 380, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    a.start(); b.start();
    return () => { a.stop(); b.stop(); };
  }, [phase, spin, swing]);

  // Drop the indicator in (refreshing) and lift it out (back to idle).
  useEffect(() => {
    const shown = phase === "refreshing" || phase === "done";
    Animated.spring(drop, { toValue: shown ? 1 : 0, damping: shown ? 11 : 20, stiffness: 170, mass: 0.8, useNativeDriver: true }).start();
  }, [phase, drop]);

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const y = Math.max(0, -e.nativeEvent.contentOffset.y);
    pull.setValue(y);
    const p = phaseRef.current;
    if (p === "refreshing" || p === "done") return;
    const next: Phase = y <= 2 ? "idle" : y >= ARM ? "armed" : "pulling";
    if (next !== p) go(next);
  }

  async function run() {
    go("refreshing");
    const started = Date.now();
    try { await onRefresh(); } finally {
      // Keep the swing visible a moment so it does not just flash, then show the check.
      setTimeout(() => {
        go("done");
        setTimeout(() => go("idle"), 850);
      }, Math.max(0, 1100 - (Date.now() - started)));
    }
  }

  const refreshControl = (
    <RefreshControl
      refreshing={phase === "refreshing"} onRefresh={run}
      // iOS: the tag replaces the system spinner. Android: the circle sits inside the green header.
      tintColor="transparent" title="" colors={[colors.selva, colors.pasto]} progressBackgroundColor={colors.limaSoft}
      progressViewOffset={insets.top + 8}
    />
  );

  // Where the indicator sits: following the finger in the bounce gap (iOS) or dropped in under the status bar.
  const pulledY = pull.interpolate({ inputRange: [0, ARM, ARM * 3], outputRange: [-70, insets.top + 4, insets.top + 40], extrapolate: "clamp" });
  const droppedY = drop.interpolate({ inputRange: [0, 1], outputRange: [-90, insets.top + 6] });
  const busy = phase === "refreshing" || phase === "done";
  const y = busy ? droppedY : pulledY;
  const opacity = busy ? drop.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] })
    : pull.interpolate({ inputRange: [6, 36], outputRange: [0, 1], extrapolate: "clamp" });
  const gap = pull.interpolate({ inputRange: [0, BACK], outputRange: [0, BACK], extrapolate: "clamp" });

  const overlay = (
    <View pointerEvents="none" style={s.layer}>
      {ios ? <Animated.View style={[s.back, { transform: [{ translateY: gap }] }]} /> : null}
      {phase !== "idle" ? (
        <Animated.View
          accessibilityLiveRegion="polite" accessibilityLabel={LABEL[phase]}
          style={[s.pill, !ios && busy && s.pillSolid, { opacity, transform: [{ translateY: y }] }]}>
          <TagOrbit pull={pull} spin={spin} swing={swing} phase={phase} />
          <Txt w="bold" size={14} color={colors.onDark}>{LABEL[phase]}</Txt>
        </Animated.View>
      ) : null}
    </View>
  );

  return { scrollProps: { refreshControl, onScroll, scrollEventThrottle: 16 }, overlay, refreshing: phase === "refreshing" };
}

const s = StyleSheet.create({
  layer: { position: "absolute", top: 0, left: 0, right: 0, alignItems: "center", zIndex: 20 },
  back: { position: "absolute", top: -BACK, left: 0, right: 0, height: BACK, backgroundColor: colors.selva },
  pill: { position: "absolute", top: 0, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 6, paddingRight: 16, paddingVertical: 4, borderRadius: 999 },
  pillSolid: { backgroundColor: colors.selvaDeep, shadowColor: colors.selvaDeep, shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  dot: { position: "absolute", width: 8, height: 8, borderRadius: 4 },
});
