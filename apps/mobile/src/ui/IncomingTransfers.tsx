import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { canWrite, colors, money, plural, radius } from "@trazagro/shared";
import { api, ApiError, type IncomingTransfer } from "../lib/api";
import { useFarm } from "../lib/farm";
import { loadSession } from "../lib/session";
import { runSync } from "../sync/engine";
import { Icon } from "./Icon";
import { Button, Chip, Txt } from "./kit";

/**
 * Animals another TrazAgro user sold to this person (by phone number). Shown on Inicio until accepted or rejected:
 * accepting brings the animal with its whole history into the chosen farm.
 */
export function IncomingTransfers({ onAccepted }: { onAccepted: () => void }) {
  const db = useSQLiteContext();
  const { farm, farms, roleOf, refresh } = useFarm();
  const [list, setList] = useState<IncomingTransfer[]>([]);
  const [target, setTarget] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string>();
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const own = farms.filter((f) => !f.isDemo && canWrite(roleOf(f.id), "animals"));

  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      const s = await loadSession();
      if (!s) return;
      try {
        const l = await api.incomingTransfers(s.token);
        if (alive) setList(l);
      } catch {
        // No signal: they show up next time.
      }
    })();
    return () => { alive = false; };
  }, []));

  async function answer(t: IncomingTransfer, accept: boolean) {
    const s = await loadSession();
    if (!s) return;
    const farmId = target[t.id] ?? (farm && own.some((f) => f.id === farm.id) ? farm.id : own[0]?.id);
    if (accept && !farmId) return setMsg({ ok: false, text: "Registra tu finca para recibir el animal." });
    setBusy(t.id);
    setMsg(undefined);
    try {
      if (accept) {
        await api.acceptTransfer(s.token, t.id, farmId!);
        await runSync(db, s.token).catch(() => undefined);
        await refresh();
        onAccepted();
        setMsg({ ok: true, text: `${t.animal.name ?? `#${t.animal.tagVisual ?? ""}`} ya está en ${farms.find((f) => f.id === farmId)?.name ?? "tu finca"}, con su historial.` });
      } else {
        await api.rejectTransfer(s.token, t.id);
      }
      setList((l) => l.filter((x) => x.id !== t.id));
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError && e.status === 0 ? "Sin señal. Intenta cuando tengas internet." : e instanceof Error ? e.message : "No se pudo." });
    } finally {
      setBusy(undefined);
    }
  }

  /** A whole lot sold at once arrives as several animals: one tap receives them all in the chosen farm. */
  async function acceptAll() {
    const s = await loadSession();
    const farmId = farm && own.some((f) => f.id === farm.id) ? farm.id : own[0]?.id;
    if (!s) return;
    if (!farmId) return setMsg({ ok: false, text: "Registra tu finca para recibir los animales." });
    setBusy("all");
    setMsg(undefined);
    const done: string[] = [];
    let problem: string | undefined;
    for (const t of list) {
      try {
        await api.acceptTransfer(s.token, t.id, farmId);
        done.push(t.id);
      } catch (e) {
        problem = e instanceof ApiError && e.status === 0 ? "Sin señal. Intenta cuando tengas internet." : e instanceof Error ? e.message : "No se pudo.";
        if (e instanceof ApiError && (e.status === 0 || e.status === 402)) break;
      }
    }
    if (done.length) {
      await runSync(db, s.token).catch(() => undefined);
      await refresh();
      onAccepted();
    }
    setList((l) => l.filter((x) => !done.includes(x.id)));
    const where = farms.find((f) => f.id === farmId)?.name ?? "tu finca";
    setMsg(problem
      ? { ok: false, text: `${done.length ? `${plural(done.length, "animal llegó", "animales llegaron")} a ${where}. ` : ""}${problem}` }
      : { ok: true, text: `${plural(done.length, "animal llegó", "animales llegaron")} a ${where}, cada uno con su historial.` });
    setBusy(undefined);
  }

  if (!list.length && !msg) return null;
  return (
    <View style={{ gap: 8 }}>
      {msg ? (
        <View style={[s.msg, { backgroundColor: msg.ok ? colors.limaSoft : colors.dangerSoft }]}>
          <Icon name={msg.ok ? "check" : "alert"} color={msg.ok ? colors.selva : colors.danger} size={18} />
          <Txt w="semibold" size={13} style={{ flex: 1 }}>{msg.text}</Txt>
        </View>
      ) : null}
      {list.length > 1 ? (
        <View style={[s.card, { backgroundColor: colors.limaSoft }]}>
          <Txt w="extrabold" size={15}>{`Te pasaron ${plural(list.length, "animal", "animales")}`}</Txt>
          <Txt size={12} color={colors.textMuted}>{`Puedes recibirlos todos de una vez${own.length > 1 ? ` en ${farm && own.some((f) => f.id === farm.id) ? farm.name : own[0]?.name}` : ""}, o uno por uno abajo.`}</Txt>
          <Button label={busy === "all" ? "Recibiendo…" : `Recibir los ${list.length}`} icon="check" disabled={!!busy} onPress={acceptAll} />
        </View>
      ) : null}
      {list.map((t) => {
        const chosen = target[t.id] ?? (farm && own.some((f) => f.id === farm.id) ? farm.id : own[0]?.id);
        const name = [t.animal.name, t.animal.tagVisual ? `#${t.animal.tagVisual}` : ""].filter(Boolean).join(" ");
        return (
          <View key={t.id} style={s.card} accessibilityLabel={`Te pasaron un animal: ${name}`}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={s.icon}><Icon name="cow" color={colors.selva} size={22} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt w="extrabold" size={15}>{`Te pasaron ${name || "un animal"}`}</Txt>
                <Txt size={12} color={colors.textMuted}>
                  {[`De ${t.fromFarm}`, t.animal.breed, `${t.events} registros`, t.price ? money(t.price) : ""].filter(Boolean).join(" · ")}
                </Txt>
              </View>
            </View>
            {own.length > 1 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {own.map((f) => <Chip key={f.id} label={f.name} active={chosen === f.id} onPress={() => setTarget({ ...target, [t.id]: f.id })} />)}
              </View>
            ) : null}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}><Button label={busy === t.id ? "Recibiendo…" : "Aceptar"} icon="check" disabled={!!busy} onPress={() => answer(t, true)} /></View>
              <View style={{ flex: 1 }}><Button kind="ghost" label="No es mío" disabled={!!busy} onPress={() => answer(t, false)} /></View>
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
