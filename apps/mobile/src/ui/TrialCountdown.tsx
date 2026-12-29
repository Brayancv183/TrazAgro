import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { colors, daysBetween, PLANS, radius, shortDate, todayDay, trialStatus, trialText } from "@trazagro/shared";
import { askOwnerForPlan } from "../lib/askOwner";
import { useFarm } from "../lib/farm";
import { getFarmPlan, getPlanState } from "../lib/plan";
import { useDbQuery } from "../lib/useDb";
import { Icon } from "./Icon";
import { Txt } from "./kit";
import { Tap } from "./motion";

/**
 * Free-trial countdown on Inicio («Te quedan 12 días de prueba del plan Esencial»). Calm while there is time, amber in
 * the last 3 days; a tap opens Suscripción. Nothing shows once the trial ended or if there never was one.
 * On someone else's farm the trial is the owner's: only administrators see it, and the tap tells the owner.
 */
export function TrialCountdown() {
  const router = useRouter();
  const today = todayDay();
  // Reloads on every visit to Inicio (useDbQuery runs again on focus), so the days go down by themselves.
  const { farm, role } = useFarm();
  const works = role !== "dueno";
  const { data: state } = useDbQuery((d) => getPlanState(d), []);
  const { data: theirs } = useDbQuery(async (d) => (farm && works ? (await getFarmPlan(d, farm.id)) ?? null : null), [farm?.id, works]);
  if (farm && works) return theirs?.trial ? <OwnerTrial farm={farm.name} owner={theirs.owner} until={theirs.trial.until} today={today} /> : null;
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

/** Days the notice of an ended trial stays on Inicio. */
const ENDED_DAYS = 30;

function OwnerTrial({ farm, owner, until, today }: { farm: string; owner?: string; until: string; today: string }) {
  const left = daysBetween(today, until);
  if (left > 7 || left < -ENDED_DAYS) return null;
  const title = left < 0 ? `La prueba gratis de ${farm} terminó` : left === 0 ? `Hoy termina la prueba gratis de ${farm}` : `La prueba gratis de ${farm} termina en ${left === 1 ? "1 día" : `${left} días`}`;
  return (
    <Tap accessibilityRole="button" accessibilityLabel={`${title}. Avisarle al dueño`} style={[s.card, { backgroundColor: colors.warnSoft }]}
      onPress={() => askOwnerForPlan({ farm, owner }, left < 0 ? "se terminó la prueba gratis" : "está por terminar la prueba gratis")}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt w="bold" size={14} color={colors.amberText}>{title}</Txt>
        <Txt size={12} color={colors.amberText}>{`El plan lo maneja ${owner ?? "el dueño"}. Toca para avisarle por WhatsApp; los datos no se pierden.`}</Txt>
      </View>
      <Icon name="chevron" color={colors.amberText} size={18} />
    </Tap>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.lg },
  days: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
});
