import { useState } from "react";
import { KeyboardAvoidingView, Linking, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import {
  colors, fonts, inviteText, normalizeReferralCode, plural, radius, REFERRAL_DAYS, REFERRAL_MIN_ANIMALS, shadow, type ReferralInfo,
} from "@trazagro/shared";
import { api, ApiError } from "../lib/api";
import { cachedReferral, refreshReferral, saveReferral } from "../lib/referral";
import { loadSession } from "../lib/session";
import { shareText } from "../lib/share";
import { useDbQuery } from "../lib/useDb";
import { Icon } from "../ui/Icon";
import { Button, Txt } from "../ui/kit";
import { Rise } from "../ui/motion";
import { CuentaHeader, StatusCard } from "../ui/cuenta/parts";

/**
 * «Invita a un vecino»: the account's code to send by WhatsApp, how many came with it, and, for a new account, where to
 * write the code of whoever invited it. Both win REFERRAL_DAYS free once the neighbor registers REFERRAL_MIN_ANIMALS animals.
 * `code` (from a link trazagro://invitar?code=…) fills in the code of whoever invited.
 */
export default function InvitarScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const [typed, setTyped] = useState(params.code ? normalizeReferralCode(params.code) : "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const { data, reload } = useDbQuery(async (d) => {
    const session = await loadSession();
    if (!session) return { logged: false as const };
    // Fresh from the server when there is signal; otherwise the last one saved.
    const info = await refreshReferral(d, session.token).catch(() => cachedReferral(d));
    return { logged: true as const, info };
  }, []);
  const info: ReferralInfo | undefined = data?.logged ? data.info : undefined;

  async function invite() {
    if (!info) return;
    const text = inviteText(info.code, info.url);
    // WhatsApp lets the person pick the neighbor; if it can't open, the share sheet (SMS, correo…).
    await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`).catch(() => shareText("Invitación a TrazAgro", text));
  }

  async function enter() {
    const session = await loadSession();
    const code = normalizeReferralCode(typed);
    if (!session || !code) return;
    setBusy(true);
    setMsg(undefined);
    try {
      const next = await api.enterReferral(session.token, code);
      await saveReferral(db, next);
      setMsg({ ok: true, text: next.invitedBy?.rewarded
        ? `¡Listo! Ya tienes ${REFERRAL_MIN_ANIMALS} animales: se entregó el mes gratis.`
        : `¡Listo! Cuando registres ${REFERRAL_MIN_ANIMALS} animales y se guarden en la nube, ganas ${REFERRAL_DAYS} días gratis.` });
      reload();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : "No se pudo revisar el código. Revisa tu conexión." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.crema }} behavior="padding">
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <CuentaHeader kicker="CRECE CON TUS VECINOS" title="Invita a un vecino" titleSize={28} />
        <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 12 }}>
          <Rise index={0}>
            <View style={s.how}>
              {[
                ["send", "Mándale tu código por WhatsApp"],
                ["user", "Tu vecino crea su cuenta y escribe tu código"],
                ["cow", `Cuando registre ${REFERRAL_MIN_ANIMALS} animales, los dos ganan un mes gratis (si no lo han ganado antes)`],
              ].map(([icon, text], i) => (
                <View key={i} style={s.step}>
                  <View style={s.stepIcon}><Icon name={icon as "send"} color={colors.selva} size={18} /></View>
                  <Txt size={14} style={{ flex: 1 }}>{text}</Txt>
                </View>
              ))}
              <Txt size={12} color={colors.textMuted}>{`Si estás en Gratis, el mes es del plan Esencial; si ya pagas, tu plan dura ${REFERRAL_DAYS} días más. Cada persona gana un solo mes en total, y cada celular pone un código una sola vez.`}</Txt>
            </View>
          </Rise>

          {data && !data.logged ? (
            <StatusCard icon="cloudOff" tone="warn" title="Inicia sesión para tener tu código"
              detail="El código va con tu cuenta, para que el mes gratis llegue a ti." action="Ir a Cuenta" onAction={() => router.push("/cuenta")} />
          ) : null}
          {data?.logged && !info ? (
            <StatusCard icon="cloudOff" tone="warn" title="Sin señal" detail="Tu código aparece cuando el celular se conecte una vez." />
          ) : null}

          {info ? (
            <Rise index={1}>
              <View style={s.codeCard}>
                <Txt w="semibold" size={11} color={colors.lima} style={{ letterSpacing: 2.4 }}>TU CÓDIGO</Txt>
                <Txt w="extrabold" size={40} color={colors.onDark} style={{ letterSpacing: 6 }}>{info.code}</Txt>
                <Txt size={13} color={colors.onDarkMuted} style={{ textAlign: "center" }}>
                  {info.invited
                    ? `${plural(info.invited, "vecino entró", "vecinos entraron")} con tu código · ${plural(info.rewarded, "mes ganado", "meses ganados")}`
                    : "Todavía nadie ha entrado con tu código"}
                </Txt>
                <Button kind="lime" icon="send" label="Invitar por WhatsApp" onPress={invite} style={{ alignSelf: "stretch", marginTop: 6 }} />
                <Txt size={12} color={colors.onDarkMuted} style={{ textAlign: "center" }}>Las fichas que compartas en PDF o enlace también llevan tu código.</Txt>
              </View>
            </Rise>
          ) : null}

          {info?.invitedBy ? (
            <StatusCard icon="check" tone="ok" title={`Entraste con el código ${info.invitedBy.code}`}
              detail={info.invitedBy.rewarded ? "La invitación ya se completó." : `Cuando registres ${REFERRAL_MIN_ANIMALS} animales, ganas ${REFERRAL_DAYS} días gratis.`} />
          ) : null}

          {info?.earned ? (
            <StatusCard icon="check" tone="ok" title="Ya ganaste tu mes gratis"
              detail={info.savedDays
                ? `Tu plan no tiene fecha de vencimiento, así que tus ${info.savedDays} días quedan guardados y se suman cuando la tenga.`
                : "Es uno por persona. Puedes seguir invitando: tu vecino igual gana el suyo."} />
          ) : null}

          {info?.canEnter ? (
            <Rise index={2}>
              <View style={s.card}>
                <Txt w="extrabold" size={17}>¿Te invitó alguien?</Txt>
                <Txt size={13} color={colors.textMuted}>Escribe su código. Se puede poner una sola vez, en el primer mes de tu cuenta.</Txt>
                <TextInput maxFontSizeMultiplier={1.2} value={typed} onChangeText={(t) => { setMsg(undefined); setTyped(normalizeReferralCode(t).slice(0, 6)); }}
                  autoCapitalize="characters" autoCorrect={false} placeholder="Ej: TERA27" placeholderTextColor={colors.hint} accessibilityLabel="Código de quien te invitó"
                  style={[s.input, { fontFamily: fonts.extrabold }]} />
                <Button label={busy ? "Revisando…" : "Usar este código"} disabled={busy || typed.length < 6} onPress={enter} />
              </View>
            </Rise>
          ) : null}

          {msg ? <Txt w="semibold" size={14} color={msg.ok ? colors.selva : colors.danger} style={{ textAlign: "center" }}>{msg.text}</Txt> : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  how: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 12, ...shadow },
  step: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.limaSoft, alignItems: "center", justifyContent: "center" },
  codeCard: { backgroundColor: colors.selva, borderRadius: radius.lg, padding: 18, gap: 6, alignItems: "center" },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 10, ...shadow },
  input: { height: 56, borderRadius: radius.md, borderWidth: 2, borderColor: colors.ring, paddingHorizontal: 16, fontSize: 24, letterSpacing: 4, color: colors.text, textAlign: "center", backgroundColor: colors.crema },
});
