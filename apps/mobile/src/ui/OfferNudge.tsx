import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { addDays, colors, shadow, shortDate, todayDay, radius } from "@trazagro/shared";
import { getPref, setPref } from "../db/repo";
import { useDbQuery } from "../lib/useDb";
import { useOffers } from "../lib/offers";
import { Icon } from "./Icon";
import { Txt } from "./kit";
import { Rise, Tap } from "./motion";

/** Days an offer stays hidden after the person closes it. */
const QUIET_DAYS = 7;

/**
 * A suggestion that belongs to the module: the screen gives the `fact` from the farm's own data («Te faltan 5 vacunas
 * de aftosa») and the offer adds what to do about it. With no fact (nothing missing) it does not show at all.
 * One per screen, closable, and once closed it stays away for a week. Tapping it opens the Tienda with `qty`
 * of the product already in the cart (or the restock list for «reponer»).
 */
export function OfferNudge({ offer: offerId, fact, qty }: { offer: string; fact?: string; qty?: number }) {
  const db = useSQLiteContext();
  const router = useRouter();
  const today = todayDay();
  const [closed, setClosed] = useState(false);
  const offers = useOffers();
  const offer = offers.find((o) => o.id === offerId && o.until >= today);
  const { data: hiddenUntil } = useDbQuery(async (d) => (await getPref(d, `offer-hidden:${offerId}`)) ?? "", [offerId]);
  if (!offer || !fact || closed || hiddenUntil === undefined || (hiddenUntil && hiddenUntil >= today)) return null;

  async function close() {
    setClosed(true);
    await setPref(db, `offer-hidden:${offerId}`, addDays(today, QUIET_DAYS));
  }

  const item = offer.productId ?? offer.quoteId;
  const n = Math.max(1, Math.round(qty ?? 1));
  function open() {
    router.push(item ? { pathname: "/tienda", params: { add: item, qty: String(n) } } : { pathname: "/tienda", params: { pedir: "todo" } });
  }
  const deal = offer.pct ? `${offer.pct} % menos hasta el ${shortDate(offer.until, today)}` : undefined;

  return (
    <Rise index={0} style={s.card}>
      <View style={s.row}>
        <View style={s.icon}><Icon name={offer.icon} color={colors.selva} size={20} /></View>
        <View style={{ flex: 1, gap: 3 }}>
          <Txt w="extrabold" size={15} style={{ lineHeight: 19 }}>{fact}</Txt>
          <Txt size={13} color={colors.textMuted} style={{ lineHeight: 18 }}>{offer.action}</Txt>
        </View>
        <Tap accessibilityRole="button" accessibilityLabel="Ocultar esta sugerencia por una semana" onPress={close} hitSlop={10} style={s.close}>
          <Icon name="x" color={colors.textMuted} size={16} width={2.4} />
        </Tap>
      </View>
      <View style={s.foot}>
        {deal ? <View style={s.deal}><Txt w="extrabold" size={12} color={colors.selva}>{deal}</Txt></View> : <View style={{ flex: 1 }} />}
        <Tap accessibilityRole="link" accessibilityLabel={`${fact}. ${offer.ask} en la Tienda`} onPress={open} style={s.ask}>
          <Txt w="bold" size={14} color={colors.onDark}>{item && n > 1 ? `${offer.ask} · ${n}` : offer.ask}</Txt>
          <Icon name="chevron" color={colors.onDark} size={14} width={2.6} />
        </Tap>
      </View>
    </Rise>
  );
}

const s = StyleSheet.create({
  card: { padding: 14, gap: 12, borderRadius: radius.lg, backgroundColor: colors.card, borderLeftWidth: 4, borderLeftColor: colors.pasto, ...shadow },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  icon: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.greenSoft, alignItems: "center", justifyContent: "center" },
  close: { width: 28, height: 28, alignItems: "center", justifyContent: "center", marginTop: -4, marginRight: -4 },
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  deal: { flexShrink: 1, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors.limaSoft },
  ask: { flexDirection: "row", alignItems: "center", gap: 6, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.selva },
});
