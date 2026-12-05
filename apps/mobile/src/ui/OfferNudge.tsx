import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { addDays, colors, todayDay } from "@trazagro/shared";
import { getPref, setPref } from "../db/repo";
import { useDbQuery } from "../lib/useDb";
import { OFFERS, type OfferPlace } from "./cuenta/catalog";
import { Icon } from "./Icon";
import { Txt } from "./kit";
import { Tap } from "./motion";

/** Days an offer stays hidden after the person closes it. */
const QUIET_DAYS = 7;

/**
 * A small offer that fits the screen ("Se acerca el ciclo de vacunación…" in Salud). Never more than one per screen,
 * it can be closed, and once closed it stays away for a week. The words come from OFFERS[].nudge.
 */
export function OfferNudge({ where }: { where: OfferPlace }) {
  const db = useSQLiteContext();
  const router = useRouter();
  const today = todayDay();
  const [closed, setClosed] = useState<string>();
  const { data: offer } = useDbQuery(async (d) => {
    for (const o of OFFERS.filter((x) => x.until >= today && x.where.includes(where))) {
      const hiddenUntil = await getPref(d, `offer-hidden:${o.id}`);
      if (!hiddenUntil || hiddenUntil < today) return o;
    }
    return null;
  }, [where, today]);
  if (!offer || closed === offer.id) return null;

  async function close() {
    setClosed(offer!.id);
    await setPref(db, `offer-hidden:${offer!.id}`, addDays(today, QUIET_DAYS));
  }

  return (
    <View style={s.box} accessibilityRole="summary">
      <Tap accessibilityRole="link" accessibilityLabel={`${offer.nudge} Ver en la Tienda`} onPress={() => router.push("/tienda")} style={s.body}>
        <View style={s.icon}>{offer.pct ? <Txt w="extrabold" size={12} color={colors.selva}>{`−${offer.pct}%`}</Txt> : <Icon name="store" color={colors.selva} size={18} />}</View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt size={13} style={{ lineHeight: 18 }}>{offer.nudge}</Txt>
          <Txt w="bold" size={13} color={colors.link}>{offer.pct ? "Ver oferta ›" : "Cotizar en la Tienda ›"}</Txt>
        </View>
      </Tap>
      <Tap accessibilityRole="button" accessibilityLabel="Cerrar oferta" onPress={close} hitSlop={10} style={s.close}>
        <Icon name="x" color={colors.textMuted} size={16} width={2.4} />
      </Tap>
    </View>
  );
}

const s = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "flex-start", gap: 4, padding: 12, paddingRight: 8, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.lima },
  body: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.limaSoft, alignItems: "center", justifyContent: "center" },
  close: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
});
