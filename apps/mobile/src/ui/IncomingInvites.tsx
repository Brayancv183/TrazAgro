import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { colors, radius, ROLE_DETAIL, type MyInvite } from "@trazagro/shared";
import { api, ApiError } from "../lib/api";
import { useFarm } from "../lib/farm";
import { loadSession } from "../lib/session";
import { runSync } from "../sync/engine";
import { PillInput, ROLE_SHORT } from "./cuenta/parts";
import { Icon } from "./Icon";
import { Button, Txt } from "./kit";

/**
 * Invitations to work on a farm, and farms someone wants to pass to this person. Shown on Inicio until answered:
 * nobody is put in a team, or left as the owner of a farm, without saying yes. Becoming the owner asks for an SMS code.
 */
export function IncomingInvites() {
  const db = useSQLiteContext();
  const { refresh, selectFarm } = useFarm();
  const [list, setList] = useState<MyInvite[]>([]);
  const [busy, setBusy] = useState<string>();
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  // Receiving a farm: the code asked for, and what was typed.
  const [asked, setAsked] = useState<{ id: string; devCode?: string }>();
  const [code, setCode] = useState("");

  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      const s = await loadSession();
      if (!s) return;
      try {
        const l = await api.myInvites(s.token);
        if (alive) setList(l);
      } catch {
        // No signal: they show up next time.
      }
    })();
    return () => { alive = false; };
  }, []));

  async function answer(v: MyInvite, accept: boolean) {
    const s = await loadSession();
    if (!s) return;
    setBusy(v.id);
    setMsg(undefined);
    try {
      if (accept && v.kind === "dueno" && asked?.id !== v.id) {
        const { devCode } = await api.requestCode(s.user.phone);
        setCode("");
        return setAsked({ id: v.id, devCode });
      }
      if (accept) {
        await api.acceptInvite(s.token, v.id, v.kind === "dueno" ? code : undefined);
        await runSync(db, s.token).catch(() => undefined);
        await refresh();
        await selectFarm(v.farmId).catch(() => undefined);
        setMsg({ ok: true, text: v.kind === "dueno" ? `${v.farmName} ahora es tuya.` : `Ya estás en ${v.farmName}.` });
      } else {
        await api.rejectInvite(s.token, v.id);
      }
      setAsked(undefined);
      setList((l) => l.filter((x) => x.id !== v.id));
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError && e.status ? e.message : "Sin señal. Intenta cuando tengas internet." });
    } finally {
      setBusy(undefined);
    }
  }

  if (!list.length && !msg) return null;
  return (
    <View style={{ gap: 8 }}>
      {msg ? (
        <View style={[s.msg, { backgroundColor: msg.ok ? colors.limaSoft : colors.dangerSoft }]} accessibilityRole="alert">
          <Icon name={msg.ok ? "check" : "alert"} color={msg.ok ? colors.selva : colors.danger} size={18} />
          <Txt w="semibold" size={13} style={{ flex: 1 }}>{msg.text}</Txt>
        </View>
      ) : null}
      {list.map((v) => {
        const coding = asked?.id === v.id;
        return (
          <View key={v.id} style={s.card}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={s.icon}><Icon name="barn" color={colors.selva} size={22} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt w="extrabold" size={15}>{v.kind === "dueno" ? `Te quieren pasar ${v.farmName}` : `Te invitaron a ${v.farmName}`}</Txt>
                <Txt size={12} color={colors.textMuted}>
                  {v.kind === "dueno" ? `${v.from} te la entrega con sus animales y registros. Serías el dueño y cuenta en tu plan.` : `${v.from} te invita como ${ROLE_SHORT[v.role]}: ${ROLE_DETAIL[v.role]}`}
                </Txt>
              </View>
            </View>
            {coding ? (
              <>
                <PillInput height={50} value={code} onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" placeholder="Código de 6 números" accessibilityLabel="Código que te llegó por SMS" />
                <Txt size={12} color={colors.textMuted}>{asked.devCode ? `Modo desarrollo: tu código es ${asked.devCode}` : "Te mandamos un código por SMS para confirmar que eres tú."}</Txt>
              </>
            ) : null}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}><Button label={busy === v.id ? "Un momento…" : coding ? "Recibirla" : "Aceptar"} icon="check" disabled={!!busy || (coding && code.length !== 6)} onPress={() => answer(v, true)} /></View>
              <View style={{ flex: 1 }}><Button kind="ghost" label="No, gracias" disabled={!!busy} onPress={() => answer(v, false)} /></View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 10, padding: 14, borderRadius: radius.lg, backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: colors.lima },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.limaSoft, alignItems: "center", justifyContent: "center" },
  msg: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: radius.sm },
});
