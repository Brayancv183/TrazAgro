import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { colors, PLANS, radius, shortDate, todayDay, trialStatus, trialText } from "@trazagro/shared";
import { getPlanState } from "../lib/plan";
import { useDbQuery } from "../lib/useDb";
import { Icon } from "./Icon";
import { Txt } from "./kit";
import { Tap } from "./motion";

/**
 * Free-trial countdown on Inicio («Te quedan 12 días de prueba del plan Esencial»). Calm while there is time, amber in
 * the last 3 days; a tap opens Suscripción. Nothing shows once the trial ended or if there never was one.
 */
export function TrialCountdown() {
  const router = useRouter();
  const today = todayDay();
  // Reloads on every visit to Inicio (useDbQuery runs again on focus), so the days go down by themselves.
  const { data: state } = useDbQuery((d) => getPlanState(d), []);
  const t = trialStatus(state?.trial, today);
  if (!t) return null;
  const close = t.daysLeft <= 3;
  const fg = close ? colors.amberText : colors.selva;
  return (
    <Tap accessibilityRole="button" accessibilityLabel={`${trialText(t)}. Ver planes`} onPress={() => router.push("/suscripcion")}
      style={[s.card, { backgroundColor: close ? colors.warnSoft : colors.limaSoft }]}>
      <View style={[s.days, { borderColor: fg }]}>
        <Txt w="extrabold" size={18} color={fg}>{t.daysLeft}</Txt>
        <Txt w="bold" size={9} color={fg}>{t.daysLeft === 1 ? "DÍA" : "DÍAS"}</Txt>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt w="bold" size={14} color={fg}>{trialText(t)}</Txt>
        <Txt size={12} color={fg}>{close
          ? `Termina el ${shortDate(t.until, today)}. Elige tu plan para seguir sin límite; tus datos no se pierden.`
          : `Gratis hasta el ${shortDate(t.until, today)}, con todo lo del plan ${PLANS[t.plan].name}.`}</Txt>
      </View>
      <Icon name="chevron" color={fg} size={18} />
    </Tap>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.lg },
  days: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
});
