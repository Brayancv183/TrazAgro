import { useEffect, useState } from "react";
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { colors, money, PLANS, type PlanId } from "@trazagro/shared";
import { askOwnerForPlan } from "../lib/askOwner";
import type { AskOwner } from "../lib/plan";
import { PlanScene } from "./PlanScene";
import { Button, Txt } from "./kit";

const native = Platform.OS !== "web";

/** Little colored dots that rise and fade over the scene, like confetti (offsets from its center). */
const DOTS = [
  { x: -78, y: -6, c: colors.lima, d: 0 }, { x: 70, y: -18, c: colors.signal, d: 120 }, { x: -52, y: -48, c: colors.rosa, d: 240 },
  { x: 54, y: -54, c: colors.lima, d: 360 }, { x: -18, y: -66, c: colors.info, d: 180 }, { x: 22, y: -70, c: colors.tierra, d: 300 },
];

/**
 * Floating window when a plan limit is reached ("limit") or a free trial starts ("gift"). Growing is good news, so the
 * tone is a celebration, not a wall: what happened, the next plan with its price, and a way out ("Ahora no").
 * With `askOwner` the farm is someone else's: no plan is offered, only telling the owner.
 */
export function PlanSheet({ open, onClose, kind, title, text, need, askOwner }: {
  open: boolean; onClose: () => void; kind: "limit" | "gift"; title: string; text: string; need?: PlanId; askOwner?: AskOwner;
}) {
  const router = useRouter();
  const [mounted, setMounted] = useState(open);
  const v = useState(() => new Animated.Value(0))[0];
  const party = useState(() => new Animated.Value(0))[0];
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (open) {
      v.setValue(0); party.setValue(0);
      Animated.spring(v, { toValue: 1, useNativeDriver: native, speed: 14, bounciness: 9 }).start();
      Animated.loop(Animated.timing(party, { toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: native })).start();
    } else if (mounted) {
      Animated.timing(v, { toValue: 0, duration: 180, useNativeDriver: native }).start(() => { party.stopAnimation(); setMounted(false); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!mounted) return null;

  const plan = need && !askOwner ? PLANS[need] : undefined;
  const go = () => { onClose(); router.push("/suscripcion"); };
  const gift = kind === "gift";

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity: v }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Cerrar" />
      </Animated.View>
      <View style={s.center} pointerEvents="box-none">
        <Animated.View accessibilityViewIsModal accessibilityRole="alert"
          style={[s.card, { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }]}>
          <View>
            <PlanScene kind={kind} />
            {DOTS.map((d, i) => (
              <Animated.View key={i} style={[s.dot, { backgroundColor: d.c, transform: [
                { translateX: d.x },
                { translateY: party.interpolate({ inputRange: [0, 1], outputRange: [d.y + 30, d.y - 6] }) },
                { scale: party.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.4, 1, 0.6] }) },
              ], opacity: party.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 1, 1, 0] }) }]} />
            ))}
          </View>

          <View style={{ padding: 22, paddingTop: 16, gap: 10 }}>
            <Txt w="extrabold" size={22} style={{ textAlign: "center" }}>{title}</Txt>
            <Txt size={15} color={colors.textMuted} style={{ textAlign: "center", lineHeight: 22 }}>{text}</Txt>

            {plan && !gift ? (
              <View style={s.plan} accessibilityLabel={`Plan ${plan.name}, ${money(plan.month)} al mes`}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <Txt w="extrabold" size={16} color={colors.selva}>{`Plan ${plan.name}`}</Txt>
                  <Txt w="bold" size={14} color={colors.selva}>{plan.month ? `${plan.from ? "desde " : ""}${money(plan.month)}/mes` : "Gratis"}</Txt>
                </View>
                <Txt size={13} color={colors.text} style={{ lineHeight: 19 }}>{plan.desc}</Txt>
              </View>
            ) : null}

            <View style={{ gap: 8, marginTop: 6 }}>
              {gift ? (
                <>
                  <Button label="¡Genial, a seguir!" onPress={onClose} />
                  <Button kind="ghost" label="Ver los planes" onPress={go} />
                </>
              ) : (
                <>
                  {askOwner ? <Button label="Avisarle al dueño" icon="chat" onPress={() => { onClose(); askOwnerForPlan(askOwner); }} />
                    : <Button label={plan ? `Quiero el plan ${plan.name}` : "Ver planes"} icon="star" onPress={go} />}
                  <Button kind="ghost" label="Ahora no" onPress={onClose} />
                </>
              )}
            </View>
            {!gift ? <Txt size={12} color={colors.textMuted} style={{ textAlign: "center" }}>Lo que ya registraste sigue siendo tuyo: nada se bloquea ni se borra.</Txt> : null}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  center: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", padding: 20 },
  card: { width: "100%", maxWidth: 400, backgroundColor: colors.card, borderRadius: 28, overflow: "hidden", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 30, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
  dot: { position: "absolute", left: "50%", top: 80, width: 10, height: 10, borderRadius: 5 },
  plan: { backgroundColor: colors.crema, borderRadius: 18, padding: 14, gap: 6, borderWidth: 1.5, borderColor: colors.lima, marginTop: 4 },
});
