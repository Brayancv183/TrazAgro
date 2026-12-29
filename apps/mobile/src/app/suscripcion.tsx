import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { colors, GPS_MONTHLY, money, PLAN_LIST, shortDate, todayDay, trialStatus, trialText, YEAR_MONTHS, radius } from "@trazagro/shared";
import { effectivePlan, farmPlanToday, getFarmPlan, getPlanState } from "../lib/plan";
import { askOwnerForPlan } from "../lib/askOwner";
import { useDbQuery } from "../lib/useDb";
import { useFarm } from "../lib/farm";
import { shareText } from "../lib/share";
import { Icon } from "../ui/Icon";
import { Button, Txt } from "../ui/kit";
import { Rise, Tap } from "../ui/motion";
import { CuentaHeader, StatusCard } from "../ui/cuenta/parts";
import { CATALOG } from "../ui/cuenta/catalog";

const PLANS = PLAN_LIST.filter((p) => p.month > 0);

/**
 * Plans (Suscripcion.dc). During the pilot everything is free; payments (PSE, Nequi) are connected in phase 2.
 * A plan belongs to a farm's owner. Whoever works on someone else's farm sees that plan and can tell the owner; to buy
 * one they open «Planes para mis fincas», which says it doesn't count for the farm where they work.
 */
export default function SuscripcionScreen() {
  const router = useRouter();
  const { farm, farms, role, roleOf } = useFarm();
  const works = !!farm && !farm.isDemo && role !== "dueno";
  const { data: theirs } = useDbQuery(async (d) => (farm && works ? (await getFarmPlan(d, farm.id)) ?? null : null), [farm?.id, works]);
  /** Farms of others: a plan bought here never counts for them. */
  const others = farms.filter((f) => !f.isDemo && roleOf(f.id) !== "dueno").map((f) => f.name).join(", ");
  const [own, setOwn] = useState(false);
  const buying = !works || own;
  const today = todayDay();
  const { data: state } = useDbQuery((d) => getPlanState(d), []);
  const current = state ? effectivePlan(state, today) : undefined;
  const onTrial = !!state?.trial && state.trial.until >= today;
  const trial = trialStatus(state?.trial, today);
  const [yearly, setYearly] = useState(false);
  const [asked, setAsked] = useState<string>();
  const price = (m: number) => money(yearly ? m * YEAR_MONTHS : m);
  const per = yearly ? "/ año" : "/ mes";

  async function want(plan: (typeof PLANS)[number]) {
    const text = `Hola, quiero el plan ${plan.name} (${plan.from ? "desde " : ""}${price(plan.month)}${plan.per ? ` ${plan.per}` : ""} ${per}) de TrazAgro para ${works ? "mis propias fincas" : farm?.name ?? "mi finca"}${others ? `. No es para ${others}, donde trabajo pero no soy el dueño` : ""}.`;
    const r = await shareText("Plan TrazAgro", text);
    if (r !== "cancelled") setAsked(plan.name);
  }

  const rfid = CATALOG.find((c) => c.id === "kit-rfid")!;
  const gps = CATALOG.find((c) => c.id === "gps")!;

  return (
    <ScrollView style={{ backgroundColor: colors.crema }} contentContainerStyle={{ paddingBottom: 40 }}>
      <CuentaHeader>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
          <Txt w="extrabold" size={31} color={colors.onDark} style={{ letterSpacing: -0.6, lineHeight: 33 }}>{buying ? "Tu plan" : "Plan de la finca"}</Txt>
          {buying ? <View accessibilityRole="radiogroup" accessibilityLabel="Forma de pago" style={s.seg}>
            {[["Mensual", false], ["Anual −2 meses", true]].map(([label, y]) => (
              <Tap key={String(label)} accessibilityRole="radio" accessibilityLabel={String(label)} accessibilityState={{ checked: yearly === y }} aria-checked={yearly === y}
                onPress={() => setYearly(y as boolean)} style={[s.segBtn, yearly === y && { backgroundColor: colors.selva }]}>
                <Txt w="bold" size={12} color={yearly === y ? colors.onDark : colors.textMuted}>{String(label)}</Txt>
              </Tap>
            ))}
          </View> : null}
        </View>
      </CuentaHeader>

      <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 10 }}>
        {works ? (
          <Rise index={0}>
            <View style={s.card}>
              <Txt w="extrabold" size={18}>{`El plan de ${farm.name} lo maneja ${theirs?.owner ?? "el dueño"}`}</Txt>
              <Txt size={14} color={colors.textMuted} style={{ lineHeight: 20 }}>
                {`${theirs ? `Hoy está en el plan ${farmPlanToday(theirs, today).name}. ` : ""}Solo el dueño puede cambiarlo. Si tú compras un plan, no le sirve a esta finca.`}
              </Txt>
              <Button label="Avisarle al dueño" icon="chat" onPress={() => askOwnerForPlan({ farm: farm.name, owner: theirs?.owner })} style={{ marginTop: 6 }} />
              {!own ? <Button kind="ghost" label="Planes para mis fincas" onPress={() => setOwn(true)} /> : null}
            </View>
          </Rise>
        ) : null}
        {buying ? <>
        {others ? <StatusCard icon="alert" tone="warn" title="Estos planes son para tus fincas" detail={`No cuentan para ${others}: ahí el plan es el del dueño.`} /> : null}
        <Rise index={0}>
          <View style={[s.card, s.current]}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Txt w="extrabold" size={18} color={colors.onDark}>{current ? `${current.name}${onTrial ? " · prueba gratis" : ""}` : "…"}</Txt>
              <View style={s.badge}><Txt w="extrabold" size={11} color={colors.selva}>Tu plan actual</Txt></View>
            </View>
            <Txt w="extrabold" size={24} color={colors.onDark} style={{ letterSpacing: -0.5 }}>
              {onTrial ? "$0 " : current && current.month ? `${price(current.month)} ` : "$0 "}<Txt w="bold" size={14} color={colors.onDarkMuted}>{onTrial ? `hasta el ${shortDate(state!.trial!.until)}` : current && current.month ? per : "para siempre"}</Txt>
            </Txt>
            {trial ? <View style={[s.badge, { alignSelf: "flex-start" }]}><Txt w="extrabold" size={12} color={colors.selva}>{trialText(trial)}</Txt></View> : null}
            <Txt size={13} color={colors.onDarkMuted} style={{ lineHeight: 19 }}>
              {current ? `${current.animals === null ? "Animales ilimitados" : `Hasta ${current.animals} animales`} · ${current.farms === null ? "fincas ilimitadas" : `hasta ${current.farms} ${current.farms === 1 ? "finca" : "fincas"}`}${current.storeDiscount ? ` · ${current.storeDiscount} % en la Tienda` : ""}. Si pasas el tope, tus datos nunca se bloquean.` : ""}
            </Txt>
          </View>
        </Rise>

        {asked ? <StatusCard icon="check" tone="ok" title={`Solicitud del plan ${asked} lista para enviar`} detail="Un asesor te contacta para activarlo." /> : null}

        {PLANS.map((p, i) => (
          <Rise key={p.id} index={i + 1}>
            <View style={s.card}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <Txt w="extrabold" size={18} style={{ flex: 1 }}>{p.name}</Txt>
                {p.id === "pro" ? <View style={[s.badge, { backgroundColor: colors.limaSoft }]}><Txt w="extrabold" size={11} color={colors.selva}>Recomendado</Txt></View> : null}
              </View>
              <Txt w="extrabold" size={24} style={{ letterSpacing: -0.5 }}>
                {`${p.from ? "Desde " : ""}${price(p.month)} `}<Txt w="bold" size={14} color={colors.textMuted}>{`${p.per ? `${p.per} ` : ""}${per}`}</Txt>
              </Txt>
              <Txt size={13} color={colors.textMuted} style={{ lineHeight: 19 }}>{p.desc}</Txt>
              <Tap accessibilityRole="button" accessibilityLabel={`Lo quiero${others ? " para mis fincas" : ""}: ${p.name}`} onPress={() => want(p)} style={[s.want, p.id === "pro" && { backgroundColor: colors.selva }]}>
                <Txt w="bold" size={14} color={p.id === "pro" ? colors.onDark : colors.selva}>{others ? "Lo quiero para mis fincas" : "Lo quiero"}</Txt>
              </Tap>
            </View>
          </Rise>
        ))}

        <Rise index={PLANS.length + 1}>
          <View style={s.card}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Icon name="gps" color={colors.info} size={22} />
              <Txt w="extrabold" size={18} style={{ flex: 1 }}>Plan GPS</Txt>
              <View style={[s.badge, { backgroundColor: colors.infoSoft }]}><Txt w="extrabold" size={11} color={colors.info}>Aparte</Txt></View>
            </View>
            <Txt w="extrabold" size={24} style={{ letterSpacing: -0.5 }}>
              {`${price(GPS_MONTHLY)} `}<Txt w="bold" size={14} color={colors.textMuted}>{`por collar ${per}`}</Txt>
            </Txt>
            <Txt size={13} color={colors.textMuted} style={{ lineHeight: 19 }}>Se suma a cualquier plan · cada animal en el mapa, geocerca y aviso si sale del potrero · necesita orejeras GPS y un gateway</Txt>
            <Tap accessibilityRole="button" accessibilityLabel="Pedir el plan GPS en la Tienda" onPress={() => router.push("/tienda")} style={s.want}>
              <Txt w="bold" size={14} color={colors.selva}>Pedirlo en la Tienda</Txt>
            </Tap>
          </View>
        </Rise>

        <Rise index={PLANS.length + 2}>
          <Tap accessibilityRole="link" accessibilityLabel="Aretes y GPS para tu finca" onPress={() => router.push("/tienda")} style={s.shop}>
            <View style={s.shopIcon}><Icon name="tag" color="#FFFFFF" size={22} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt w="extrabold" size={15} color={colors.tierraDeep}>Aretes y GPS para tu finca</Txt>
              <Txt size={13} color={colors.tierraDeep}>{`Kit de aretes ${money(rfid.price)} · Orejera GPS ${money(gps.price)}`}</Txt>
            </View>
            <Icon name="chevron" color={colors.tierraDeep} size={18} width={2.4} />
          </Tap>
        </Rise>
        <Txt size={12} color={colors.textMuted} style={{ textAlign: "center" }}>Durante el piloto no se cobra nada · Pago con PSE y Nequi llega en la fase 2 · La prueba gratis se da una vez</Txt>
        </> : null}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  seg: { flexDirection: "row", gap: 4, padding: 4, backgroundColor: colors.card, borderRadius: 999, borderWidth: 1, borderColor: colors.outline },
  segBtn: { height: 36, paddingHorizontal: 10, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  card: { borderRadius: radius.lg, padding: 16, gap: 6, backgroundColor: colors.card, shadowColor: colors.selva, shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  current: { backgroundColor: colors.selva, shadowOpacity: 0.3, shadowRadius: 22, shadowOffset: { width: 0, height: 12 } },
  badge: { backgroundColor: colors.card, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  want: { marginTop: 4, height: 44, borderRadius: 22, backgroundColor: colors.limaSoft, alignItems: "center", justifyContent: "center" },
  shop: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, backgroundColor: colors.tierraSoft, borderRadius: radius.md },
  shopIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.tierra, alignItems: "center", justifyContent: "center" },
});
