import { useCallback, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { colors, fonts, normalizePhone, plural, radius } from "@trazagro/shared";
import { api, ApiError } from "../lib/api";
import { useFarm } from "../lib/farm";
import { clearSession, loadSession, saveSession, type Session } from "../lib/session";
import { getPref, setPref } from "../db/core";
import { refreshPeople } from "../lib/people";
import { EXPIRED_PREF } from "../sync/auto";
import { clearAccountData, conflictDiff, discardRejected, dropConflict, keepMine, runSync, syncStatus, type SyncStatus } from "../sync/engine";
import { Icon } from "../ui/Icon";
import { Button, HeaderButton, Txt } from "../ui/kit";
import { Rise, Tap } from "../ui/motion";
import { useScale } from "../ui/scale";
import { Avatar, CuentaHeader, GlassTag, ListRow, PillInput, SectionKicker, SoftCard, StatusCard } from "../ui/cuenta/parts";

type Msg = { tone: "ok" | "danger" | "warn"; text: string };

/** "hace un momento", "hoy 4:10 p. m.", "12 oct 4:10 p. m." */
function when(iso?: string) {
  if (!iso) return undefined;
  const d = new Date(iso);
  const mins = (Date.now() - d.getTime()) / 60000;
  if (mins < 2) return "hace un momento";
  const time = d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" });
  if (new Date().toDateString() === d.toDateString()) return `hoy ${time}`;
  return `${d.toLocaleDateString("es-CO", { day: "numeric", month: "short" })} ${time}`;
}

/**
 * Account and backup. Signed out: phone + SMS code (Login.dc). Signed in: profile header (PerfilUsuario.dc) with the
 * sync state drawn like ToastSync.dc, rejected changes and the two-step sign-out.
 */
export default function CuentaScreen() {
  const db = useSQLiteContext();
  const farmCtx = useFarm();
  const [session, setSession] = useState<Session | null>();
  const [status, setStatus] = useState<SyncStatus>();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [devCode, setDevCode] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [erase, setErase] = useState<string>(); // undefined: closed; text: what they typed to confirm
  const [message, setMessage] = useState<Msg>();
  const [newName, setNewName] = useState<string>(); // undefined: not being edited

  const refresh = useCallback(async () => {
    const s = await loadSession();
    setSession(s);
    setStatus(await syncStatus(db));
    // The session ran out (6 months without a backup): bring the number back and say why they must enter again.
    const expired = s ? undefined : await getPref(db, EXPIRED_PREF);
    if (expired) {
      setPhone((p) => p || expired.replace("+57", ""));
      setMessage((m) => m ?? { tone: "warn", text: "Tu sesión venció porque pasaron 6 meses sin guardar en la nube. Tus datos siguen en este celular: entra de nuevo con tu número para seguir respaldándolos." });
    }
  }, [db]);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setMessage(undefined);
    try {
      await fn();
    } catch (e) {
      setMessage({ tone: "danger", text: e instanceof ApiError ? e.message : "No pudimos conectar con el servidor. Revisa la señal e intenta de nuevo; lo que anotaste sigue guardado en el celular." });
    } finally {
      setBusy(false);
      await refresh();
      await farmCtx.refresh();
    }
  }

  const sendCode = () => act(async () => {
    if (!normalizePhone(phone)) throw new ApiError(400, "Escribe un celular colombiano de 10 dígitos.");
    const res = await api.requestCode(phone);
    setCodeSent(true);
    setDevCode(res.devCode);
  });

  const verify = () => act(async () => {
    const res = await api.verifyCode(phone, code.trim());
    await saveSession({ ...res, renewedAt: new Date().toISOString() });
    await setPref(db, EXPIRED_PREF, "");
    setCodeSent(false);
    setCode("");
    const r = await runSync(db, res.token);
    setMessage({ tone: "ok", text: `Listo. Se subieron ${r.pushed} cambios y bajaron ${r.pulled}.` });
  });

  // The name the team sees next to what this person writes.
  const saveName = () => act(async () => {
    const { fullName } = await api.setName(session!.token, newName!.trim());
    await saveSession({ ...session!, user: { ...session!.user, fullName } });
    await refreshPeople(db, session!.token).catch(() => undefined);
    setNewName(undefined);
    setMessage({ tone: "ok", text: "Nombre guardado. Tu equipo lo ve en lo que anotes." });
  });

  const syncNow = () => act(async () => {
    const r = await runSync(db, session!.token);
    setMessage(r.rejected.length
      ? { tone: "warn", text: `${r.rejected.length} cambios no se pudieron subir: ${r.rejected[0]!.reason}` }
      : r.conflicts
      ? { tone: "warn", text: `${plural(r.conflicts, "registro lo cambió", "registros los cambió")} otra persona después que tú. Revisa abajo cuál versión dejar.` }
      : { tone: "ok", text: `Guardado en la nube. Subieron ${r.pushed} cambios y bajaron ${r.pulled}${r.photosUp || r.photosDown ? ` · fotos: ${r.photosUp ?? 0} subidas, ${r.photosDown ?? 0} bajadas` : ""}.` });
  });

  // Unsent changes would be lost: the first tap only warns; signing out then clears this account's data.
  const logout = () => {
    if (status?.pending && !confirmLogout) return setConfirmLogout(true);
    act(async () => {
      await clearAccountData(db);
      await clearSession();
      await setPref(db, EXPIRED_PREF, "");
      setConfirmLogout(false);
    });
  };

  // A lost or stolen phone: every session of the account ends, this one too. Unsent changes would be lost, so they go first.
  const logoutEverywhere = () => {
    if (status?.pending) return setMessage({ tone: "warn", text: `Primero toca «Guardar en la nube ahora»: tienes ${status.pending} cambios sin subir que se perderían.` });
    act(async () => {
      await api.logoutAll(session!.token);
      await clearAccountData(db);
      await clearSession();
      await setPref(db, EXPIRED_PREF, "");
      setMessage({ tone: "ok", text: "Se cerró la sesión en todos los celulares. Para volver a entrar usa tu número y el código por SMS." });
    });
  };

  // Google Play and Ley 1581: the person can erase their account and data from the app.
  const deleteAccount = () => act(async () => {
    await api.deleteAccount(session!.token);
    await clearAccountData(db);
    await clearSession();
    await setPref(db, EXPIRED_PREF, "");
    setErase(undefined);
    setPhone("");
    setMessage({ tone: "ok", text: "Tu cuenta se borró. Si vuelves a entrar con tu número empiezas con una cuenta nueva y vacía." });
  });

  if (session === undefined) return <View style={{ flex: 1, backgroundColor: colors.crema }} />;

  if (!session) {
    return (
      <Login phone={phone} setPhone={(t) => { setPhone(t); setCodeSent(false); }} code={code} setCode={setCode} codeSent={codeSent}
        onBack={() => { setCodeSent(false); setCode(""); setMessage(undefined); }}
        devCode={devCode} busy={busy} message={message} sendCode={sendCode} verify={verify} />
    );
  }

  const realFarms = farmCtx.farms.filter((f) => !f.isDemo).length;
  const name = session.user.fullName ?? session.user.phone.replace("+57", "");
  const last = when(status?.lastSync);

  return (
    <ScrollView style={{ backgroundColor: colors.crema }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <CuentaHeader>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <Avatar name={name} size={64} tone="lima" />
          <View style={{ flex: 1, gap: 3, minWidth: 0 }}>
            <Txt w="semibold" size={11} color={colors.lima} style={{ letterSpacing: 2.4 }}>{`CUENTA Y RESPALDO · ${plural(realFarms, "FINCA", "FINCAS")}`}</Txt>
            <Txt w="extrabold" size={26} color={colors.onDark} style={{ lineHeight: 29 }}>Tu cuenta</Txt>
            <Txt size={13} color={colors.onDarkMuted}>{`${session.user.fullName ? `${session.user.fullName} · ` : ""}${formatPhone(session.user.phone)}`}</Txt>
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <GlassTag>{last ? `Guardado en la nube: ${last}` : "Todavía sin guardar en la nube"}</GlassTag>
          <GlassTag>{Platform.OS === "web" ? "Navegador" : Platform.OS === "ios" ? "iPhone" : "Android"}</GlassTag>
        </View>
      </CuentaHeader>

      <View style={{ paddingHorizontal: 16, gap: 12 }}>
        <Rise index={0}>
          {status?.pending ? (
            <StatusCard icon="cloudOff" tone="warn" title={`${status.pending} cambios por subir`} detail="Todo sigue funcionando en este celular"
              action={busy ? "…" : "Probar"} actionLabel="Probar guardar en la nube" onAction={busy ? undefined : syncNow} />
          ) : (
            <StatusCard icon="cloudOk" tone="ok" title="Todo está respaldado" bar
              detail={status?.lastSync ? `Guardado en la nube: ${new Date(status.lastSync).toLocaleString("es-CO")}` : "Todavía no se ha guardado en la nube."} />
          )}
        </Rise>

        {message ? (
          <Rise index={1}>
            <StatusCard icon={message.tone === "ok" ? "check" : "alert"} tone={message.tone === "ok" ? "dark" : message.tone} dark={message.tone === "ok"}
              title={message.text} action="Cerrar" actionLabel="Cerrar aviso" onAction={() => setMessage(undefined)} />
          </Rise>
        ) : null}

        {status?.rejected.length ? (
          <Rise index={2}>
            <SoftCard style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={[s.round, { backgroundColor: colors.dangerSoft }]}><Icon name="alert" color={colors.danger} size={20} /></View>
                <Txt w="extrabold" size={15} color={colors.danger} style={{ flex: 1 }}>{`${status.rejected.length} cambios rechazados por el servidor`}</Txt>
              </View>
              {status.rejected.slice(0, 5).map((r) => <Txt key={r.id} size={13} color={colors.textMuted}>{`· ${r.reason}`}</Txt>)}
              <Txt size={13} color={colors.textMuted}>Se quedan en este celular pero no se suben. Si no los necesitas en la nube, descártalos.</Txt>
              <Button kind="ghost" label="Descartar cambios rechazados" disabled={busy}
                onPress={() => act(async () => { await discardRejected(db, status.rejected.map((r) => r.id)); })} />
            </SoftCard>
          </Rise>
        ) : null}

        {status?.conflicts.length ? (
          <Rise index={2}>
            <SoftCard style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={[s.round, { backgroundColor: colors.limaSoft }]}><Icon name="sync" color={colors.selva} size={20} /></View>
                <Txt w="extrabold" size={15} style={{ flex: 1 }}>{`${plural(status.conflicts.length, "cambio", "cambios")} en dos celulares`}</Txt>
              </View>
              <Txt size={13} color={colors.textMuted}>Otra persona cambió lo mismo después que tú, sin señal. Quedó su versión; si la tuya era la buena, úsala.</Txt>
              {status.conflicts.slice(0, 5).map((c) => (
                <View key={c.id} style={s.conflict}>
                  <Txt w="bold" size={14}>{c.label}</Txt>
                  {conflictDiff(c).slice(0, 3).map((d) => <Txt key={d} size={12} color={colors.textMuted}>{`· ${d}`}</Txt>)}
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Button kind="ghost" label="Usar mi versión" disabled={busy}
                        onPress={() => act(async () => { await keepMine(db, c); if (session) await runSync(db, session.token); })} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button kind="ghost" label="Dejar la otra" disabled={busy} onPress={() => act(async () => { await dropConflict(db, c.id); })} />
                    </View>
                  </View>
                </View>
              ))}
            </SoftCard>
          </Rise>
        ) : null}

        <Rise index={3}>
          <Button label={busy ? "Guardando…" : "Guardar en la nube ahora"} icon="sync" onPress={syncNow} disabled={busy} />
        </Rise>

        <Rise index={4}>
          <SoftCard list>
            <SectionKicker style={{ marginTop: 10, marginBottom: 2 }}>TUS DATOS</SectionKicker>
            {newName === undefined ? (
              <ListRow>
                <View style={{ flex: 1 }}>
                  <Txt w="semibold" size={15}>{session.user.fullName ?? "Sin nombre todavía"}</Txt>
                  <Txt size={12} color={colors.textMuted}>Así sales en lo que anotas en la finca</Txt>
                </View>
                <Tap accessibilityRole="button" accessibilityLabel="Cambiar mi nombre" onPress={() => setNewName(session.user.fullName ?? "")} hitSlop={8} style={{ minHeight: 44, justifyContent: "center" }}>
                  <Txt w="bold" size={14} color={colors.link}>{session.user.fullName ? "Cambiar" : "Poner nombre"}</Txt>
                </Tap>
              </ListRow>
            ) : (
              <ListRow style={{ flexWrap: "wrap" }}>
                <View style={{ flex: 1, minWidth: 180 }}><PillInput height={48} value={newName} onChangeText={setNewName} maxLength={80} autoCapitalize="words" placeholder="Ej: Pedro Ruiz" accessibilityLabel="Tu nombre" /></View>
                <Button label="Guardar" disabled={busy || newName.trim().length < 2} onPress={saveName} />
              </ListRow>
            )}
            <ListRow>
              <Txt w="semibold" size={15} style={{ flex: 1 }}>Celular</Txt>
              <Txt w="bold" size={15}>{formatPhone(session.user.phone)}</Txt>
            </ListRow>
            <ListRow>
              <Txt w="semibold" size={15} style={{ flex: 1 }}>Fincas respaldadas</Txt>
              <Txt w="bold" size={15}>{String(realFarms)}</Txt>
            </ListRow>
            <ListRow last>
              <View style={{ flex: 1 }}>
                <Txt w="semibold" size={15}>Finca de prueba</Txt>
                <Txt size={12} color={colors.textMuted}>La finca de prueba no se sube: solo tus fincas reales.</Txt>
              </View>
              <Txt w="bold" size={15} color={colors.textMuted}>No se sube</Txt>
            </ListRow>
          </SoftCard>
        </Rise>

        <Rise index={5} style={{ gap: 10 }}>
          {confirmLogout ? (
            <View accessibilityRole="alert" style={s.confirm}>
              <Txt w="bold" size={15} color={colors.urgentText}>{`Tienes ${status?.pending} cambios sin subir`}</Txt>
              <Txt size={14} color={colors.urgentText} style={{ lineHeight: 20 }}>Si cierras sesión ahora se pierden. Toca “Guardar en la nube ahora” cuando tengas señal, o confirma para cerrar igual.</Txt>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><Tap accessibilityRole="button" accessibilityLabel="Cancelar" onPress={() => setConfirmLogout(false)} style={[s.confirmBtn, { backgroundColor: colors.card }]}>
                  <Txt w="bold" size={14}>Cancelar</Txt>
                </Tap></View>
                <View style={{ flex: 1.6 }}><Tap accessibilityRole="button" accessibilityLabel="Cerrar sesión y borrar cambios" disabled={busy} onPress={logout} style={[s.confirmBtn, { backgroundColor: colors.danger }]}>
                  <Txt w="bold" size={14} color={colors.onDark}>Cerrar sesión y borrar cambios</Txt>
                </Tap></View>
              </View>
            </View>
          ) : (
            <Tap accessibilityRole="button" accessibilityLabel="Cerrar sesión" disabled={busy} onPress={logout} style={s.logout}>
              <Icon name="logout" color={colors.danger} size={18} />
              <Txt w="bold" size={15} color={colors.danger}>Cerrar sesión</Txt>
            </Tap>
          )}
          <Txt size={13} color={colors.textMuted} style={{ textAlign: "center", paddingHorizontal: 8 }}>Al cerrar sesión se borran de este celular tus fincas; vuelven al iniciar sesión otra vez.</Txt>
        </Rise>

        <Rise index={6} style={{ gap: 10, marginTop: 8 }}>
          <Tap accessibilityRole="button" accessibilityLabel="Cerrar sesión en todos los celulares" disabled={busy} onPress={logoutEverywhere} style={{ alignSelf: "center", padding: 10 }}>
            <Txt w="semibold" size={14} color={colors.danger} style={{ textDecorationLine: "underline" }}>¿Perdiste el celular? Cerrar sesión en todos</Txt>
          </Tap>
          {erase === undefined ? (
            <Tap accessibilityRole="button" accessibilityLabel="Borrar mi cuenta" disabled={busy} onPress={() => setErase("")} style={{ alignSelf: "center", padding: 10 }}>
              <Txt w="semibold" size={14} color={colors.danger} style={{ textDecorationLine: "underline" }}>Borrar mi cuenta</Txt>
            </Tap>
          ) : (
            <View accessibilityRole="alert" style={s.confirm}>
              <Txt w="bold" size={15} color={colors.urgentText}>¿Borrar tu cuenta para siempre?</Txt>
              <Txt size={14} color={colors.urgentText} style={{ lineHeight: 20 }}>
                Se borran tu cuenta, las fincas donde eres el dueño con sus animales, fotos y registros (también para las personas de tu equipo) y tu acceso a las fincas de otros. No se puede deshacer.
              </Txt>
              <Txt w="semibold" size={13} color={colors.urgentText}>Escribe BORRAR para confirmar</Txt>
              <TextInput value={erase} onChangeText={setErase} autoCapitalize="characters" autoCorrect={false} placeholder="BORRAR"
                accessibilityLabel="Escribe BORRAR para confirmar" style={s.eraseInput} placeholderTextColor={colors.textMuted} />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><Tap accessibilityRole="button" accessibilityLabel="Cancelar" onPress={() => setErase(undefined)} style={[s.confirmBtn, { backgroundColor: colors.card }]}>
                  <Txt w="bold" size={14}>Cancelar</Txt>
                </Tap></View>
                <View style={{ flex: 1.6 }}><Tap accessibilityRole="button" accessibilityLabel="Borrar mi cuenta para siempre"
                  disabled={busy || erase.trim().toUpperCase() !== "BORRAR"} onPress={deleteAccount}
                  style={[s.confirmBtn, { backgroundColor: colors.danger, opacity: erase.trim().toUpperCase() === "BORRAR" ? 1 : 0.45 }]}>
                  <Txt w="bold" size={14} color={colors.onDark}>{busy ? "Borrando…" : "Borrar para siempre"}</Txt>
                </Tap></View>
              </View>
            </View>
          )}
        </Rise>
      </View>
    </ScrollView>
  );
}

const formatPhone = (p: string) => {
  const d = p.replace(/^\+57/, "");
  return d.length === 10 ? `+57 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : p;
};

/** Login.dc: white page, dotted orbit, wordmark, phone with +57, then six code boxes. */
function Login({ phone, setPhone, code, setCode, codeSent, onBack, devCode, busy, message, sendCode, verify }: {
  phone: string; setPhone: (t: string) => void; code: string; setCode: (t: string) => void; codeSent: boolean; onBack: () => void;
  devCode?: string; busy: boolean; message?: Msg; sendCode: () => void; verify: () => void;
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [focused, setFocused] = useState(false);
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.card }} behavior="padding">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingTop: insets.top }}>
          <View style={{ position: "absolute", top: insets.top + 12, left: 16, zIndex: 2 }}>
            <View style={{ borderRadius: 23, backgroundColor: colors.selva }}>
              <HeaderButton icon="back" label="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
            </View>
          </View>
          <Logo />
        </View>

        <View style={{ marginHorizontal: 20, marginTop: 14, gap: 12 }}>
          {!codeSent ? (
            <>
              <Rise index={0}>
                <Txt w="extrabold" size={28} style={{ letterSpacing: -0.56, lineHeight: 30 }}>
                  Tu ganado, <Txt w="extrabold" size={28} color={colors.link}>siempre a la mano.</Txt>
                </Txt>
              </Rise>
              <Rise index={1}><Txt size={14} color={colors.textMuted}>Inicia sesión para respaldar tus datos y verlos en otro celular.</Txt></Rise>
              <Rise index={2}>
                <PillInput prefix="+57" big height={58} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Ej: 315 444 0099"
                  editable={!busy} accessibilityLabel="Número de celular" />
              </Rise>
              <Rise index={3}>
                <Tap accessibilityRole="button" accessibilityLabel="Enviarme el código por SMS" disabled={busy} onPress={sendCode} style={s.primary}>
                  <Txt w="bold" size={16} color={colors.onDark}>{busy ? "Enviando…" : "Enviarme el código por SMS"}</Txt>
                </Tap>
              </Rise>
              <Rise index={4} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={s.rule} /><Txt size={13} color={colors.textMuted}>o</Txt><View style={s.rule} />
              </Rise>
              <Rise index={5}>
                <Tap accessibilityRole="link" accessibilityLabel="Seguir sin cuenta" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={s.secondary}>
                  <Txt w="bold" size={14} color={colors.tierra}>Seguir sin cuenta, solo en este celular</Txt>
                  <Icon name="arrowRight" color={colors.tierra} size={16} width={2.4} />
                </Tap>
              </Rise>
            </>
          ) : (
            <>
              <Tap accessibilityRole="button" accessibilityLabel="Cambiar celular" onPress={onBack} style={{ alignSelf: "flex-start", minHeight: 32, justifyContent: "center" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Icon name="back" color={colors.link} size={16} width={2.4} /><Txt w="bold" size={14} color={colors.link}>Cambiar</Txt></View>
              </Tap>
              <Txt w="extrabold" size={28} style={{ letterSpacing: -0.56 }}>Escribe el código</Txt>
              <Txt size={14} color={colors.textMuted}>{`Lo enviamos por SMS al ${formatPhone(normalizePhone(phone) ?? phone)}`}</Txt>
              <View accessibilityLabel="Código de 6 dígitos" style={{ position: "relative" }}>
                <View style={{ flexDirection: "row", gap: 8 }} pointerEvents="none">
                  {Array.from({ length: 6 }, (_, i) => {
                    const active = focused && (i === code.length || (code.length === 6 && i === 5));
                    return (
                      <View key={i} style={[s.digit, active && { backgroundColor: colors.card, borderColor: colors.selva }]}>
                        <Txt w="extrabold" size={24}>{code[i] ?? ""}</Txt>
                      </View>
                    );
                  })}
                </View>
                <TextInput maxFontSizeMultiplier={1.2} value={code} onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" placeholder="••••••"
                  placeholderTextColor="transparent" accessibilityLabel="Código de 6 dígitos" autoFocus maxLength={6} textContentType="oneTimeCode" autoComplete="sms-otp"
                  onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} caretHidden
                  style={[StyleSheet.absoluteFill, { color: "transparent", fontFamily: fonts.bold, fontSize: 1, opacity: Platform.OS === "web" ? 0.01 : 0.02 } as never]} />
              </View>
              {devCode ? (
                <View style={s.dev}>
                  <Icon name="info" color={colors.warn} size={20} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt w="bold" size={14} color={colors.warn}>{`Modo desarrollo: tu código es ${devCode}`}</Txt>
                    <Txt size={12} color={colors.warn}>En producción llegará por SMS.</Txt>
                  </View>
                </View>
              ) : null}
              <Tap accessibilityRole="button" accessibilityLabel="Entrar" disabled={busy || code.length !== 6} onPress={verify} style={s.primary}>
                <Txt w="bold" size={16} color={colors.onDark}>{busy ? "Verificando…" : "Entrar"}</Txt>
              </Tap>
              <Tap accessibilityRole="button" accessibilityLabel="Pedir otro código" disabled={busy} onPress={sendCode} style={{ alignSelf: "center", minHeight: 44, justifyContent: "center" }}>
                <Txt size={13} color={colors.textMuted}>¿No llegó? <Txt w="bold" size={13} color={colors.link}>Pedir otro código</Txt></Txt>
              </Tap>
            </>
          )}
          {message ? (
            <StatusCard icon={message.tone === "ok" ? "check" : "alert"} tone={message.tone === "ok" ? "ok" : message.tone} title={message.text} />
          ) : null}
        </View>

        <View style={{ flex: 1, minHeight: 130 }} />
        <View style={{ height: 110 }}>
          <Svg width="100%" height={110} viewBox="0 0 390 150" preserveAspectRatio="none" style={{ position: "absolute", left: 0, bottom: 0 }}>
            <Path d="M0 150V70C70 30 140 40 200 80S320 120 390 60v90z" fill={colors.lima} />
            <Path d="M0 150V100C90 60 170 70 240 105s110 30 150 10v35z" fill={colors.pasto} />
            <Path d="M0 150v-20c100-30 200-20 280 0s90 10 110 0v20z" fill={colors.link} />
          </Svg>
          <Txt w="semibold" size={11} color={colors.onDark} style={{ position: "absolute", left: 0, right: 0, bottom: 12 + Math.min(insets.bottom, 34), textAlign: "center", letterSpacing: 2.6 }}>FUNCIONA SIN INTERNET</Txt>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** TrazAgro logo from the brand guide (docs/identidad visual): cow in the connected orbit + wordmark, then the tagline. */
function Logo() {
  const { width } = useScale();
  const w = Math.min(260, width * 0.66);
  return (
    <View style={{ alignItems: "center", paddingTop: 58, paddingBottom: 6, gap: 10 }} accessibilityRole="image" accessibilityLabel="TrazAgro, trazabilidad ganadera">
      <Image source={require("../../assets/logo-trazagro.png")} style={{ width: w, height: w * (647 / 900) }} resizeMode="contain" />
      <Txt w="semibold" size={11} color={colors.selva} style={{ letterSpacing: 2.6 }}>TRAZABILIDAD GANADERA</Txt>
    </View>
  );
}

const s = StyleSheet.create({
  round: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  conflict: { gap: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line },
  primary: { height: 56, borderRadius: 28, backgroundColor: colors.selva, alignItems: "center", justifyContent: "center" },
  secondary: { minHeight: 54, borderRadius: 27, borderWidth: 1.5, borderColor: colors.outline, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  rule: { flex: 1, height: 1, backgroundColor: colors.divider },
  digit: { flex: 1, height: 58, borderRadius: radius.md, backgroundColor: colors.tint, borderWidth: 2, borderColor: colors.tint, alignItems: "center", justifyContent: "center" },
  dev: { flexDirection: "row", gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: colors.warnSoft, alignItems: "flex-start" },
  logout: { height: 52, borderRadius: 26, borderWidth: 1.5, borderColor: colors.dangerLine, backgroundColor: colors.card, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  confirm: { gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: colors.dangerSoft },
  eraseInput: { height: 48, borderRadius: radius.sm, backgroundColor: colors.card, paddingHorizontal: 14, fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  confirmBtn: { minHeight: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
});
