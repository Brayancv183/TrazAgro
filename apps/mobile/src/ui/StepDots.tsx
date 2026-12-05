import { StyleSheet, View } from "react-native";
import { colors } from "@trazagro/shared";
import { Icon } from "./Icon";
import { Txt } from "./kit";

const HALO = 42;
const DOT = 32;
const LINE = "rgba(174,213,129,0.6)";

/**
 * Numbered progress dots for the 4-step flows (Nuevo animal, Registrar). Each column draws the dashed line to its
 * neighbours from its own dot's center, so the line always starts at the first dot and ends at the last one, on
 * every screen width. The halo of the current step is a real view (Android ignores CSS outlines). `step` = labels.length
 * means all done.
 */
export function StepDots({ labels, step }: { labels: string[]; step: number }) {
  const last = labels.length - 1;
  return (
    <View style={s.row} accessibilityLabel={`Paso ${Math.min(step + 1, labels.length)} de ${labels.length}`}>
      {labels.map((l, i) => {
        const done = i < step, now = i === step;
        return (
          <View key={l} style={s.col}>
            {i > 0 ? <View style={[s.line, { left: 0, right: "50%", marginRight: HALO / 2 }]} /> : null}
            {i < last ? <View style={[s.line, { left: "50%", right: 0, marginLeft: HALO / 2 }]} /> : null}
            <View style={[s.halo, now && { backgroundColor: "rgba(174,213,129,0.3)" }]}>
              <View style={[s.dot, done ? s.done : now ? s.now : s.idle]}>
                {done ? <Icon name="check" color={colors.selva} size={16} width={3} /> : <Txt w="extrabold" size={14} color={now ? colors.selva : colors.onDarkMuted}>{i + 1}</Txt>}
              </View>
            </View>
            <Txt w="semibold" size={12} color={now ? colors.onDark : colors.onDarkMuted} numberOfLines={1}>{l}</Txt>
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", marginBottom: 4 },
  col: { flex: 1, alignItems: "center", gap: 4 },
  line: { position: "absolute", top: HALO / 2 - 1, borderTopWidth: 2, borderStyle: "dashed", borderColor: LINE },
  halo: { width: HALO, height: HALO, borderRadius: HALO / 2, alignItems: "center", justifyContent: "center" },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, alignItems: "center", justifyContent: "center" },
  now: { backgroundColor: colors.lima },
  done: { backgroundColor: colors.onDark },
  idle: { backgroundColor: colors.selva, borderWidth: 2, borderColor: LINE },
});
