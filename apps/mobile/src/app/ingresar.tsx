import { useEffect, useState } from "react";
import { Image, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { colors, fonts, normalizePhone, radius } from "@trazagro/shared";
import { api, ApiError } from "../lib/api";
import { useFarm } from "../lib/farm";
import { loadSession, saveSession } from "../lib/session";
import { setPref } from "../db/core";
import { EXPIRED_PREF } from "../sync/auto";
import { runSync } from "../sync/engine";
import { Icon } from "../ui/Icon";
import { Txt } from "../ui/kit";
import { Tap } from "../ui/motion";
import { PillInput, StatusCard } from "../ui/cuenta/parts";
import { DownloadQr, StoreBadges } from "../ui/web/StoreBadges";
import { BrandLoader } from "../ui/BrandLoader";

/** Desde este ancho se muestra la versión de computador: foto a la izquierda y formulario a la derecha. */
const WIDE = 960;
const SITE = "https://trazagro.com";

type Msg = { tone: "ok" | "danger" | "warn"; text: string };

/**
 * Inicio de sesión de la plataforma web (computador). Llega aquí el botón «Ingresar» de la página trazagro.com.
 * Es el mismo número y el mismo código por SMS de la app del celular: al entrar se bajan los datos de la nube.
 */
export default function IngresarScreen() {
  const db = useSQLiteContext();
  const farmCtx = useFarm();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [devCode, setDevCode] = useState<string>();
  const [busy, setBusy] = useState<"" | "code" | "verify" | "sync">("");
  const [message, setMessage] = useState<Msg>();

  // Ya tiene sesión: directo a su finca.
  useEffect(() => { loadSession().then((s) => { if (s) router.replace("/"); }); }, [router]);

  async function act(kind: "code" | "verify", fn: () => Promise<void>) {
    setBusy(kind);
    setMessage(undefined);
    try {
      await fn();
    } catch (e) {
      setMessage({ tone: "danger", text: e instanceof ApiError ? e.message : "No pudimos conectarnos. Revisa el internet e intenta de nuevo." });
    } finally {
      setBusy("");
    }
  }

  const sendCode = () => act("code", async () => {
    if (!normalizePhone(phone)) throw new ApiError(400, "Escribe un celular colombiano de 10 dígitos.");
    const res = await api.requestCode(phone);
    setCodeSent(true);
    setCode("");
    setDevCode(res.devCode);
  });

  const verify = () => act("verify", async () => {
    if (code.length !== 6) return;
    const res = await api.verifyCode(phone, code.trim());
    await saveSession({ ...res, renewedAt: new Date().toISOString() });
    await setPref(db, EXPIRED_PREF, "");
    setBusy("sync");
    await runSync(db, res.token);
    await farmCtx.refresh();
    router.replace("/");
  });

  const form = (
    <View style={{ width: "100%", maxWidth: 420, gap: 16 }}>
      <Brand />
      {busy === "sync" ? (
        <View style={{ paddingVertical: 40, alignItems: "center", gap: 14 }}>
          <BrandLoader size={64} label="Trayendo los datos de tu finca" />
          <Txt w="bold" size={18}>Trayendo los datos de tu finca…</Txt>
          <Txt size={14} color={colors.textMuted} style={{ textAlign: "center" }}>La primera vez puede tardar un poco si tienes muchos animales y fotos.</Txt>
        </View>
      ) : !codeSent ? (
        <>
          <View style={{ gap: 8 }}>
            <Txt w="extrabold" size={34} style={{ letterSpacing: -0.9, lineHeight: 38 }}>Ingresa a tu finca</Txt>
            <Txt size={16} color={colors.textMuted} style={{ lineHeight: 23 }}>Usa el mismo número de celular de la app. Te enviamos un código por SMS.</Txt>
          </View>
          <View style={{ gap: 8 }}>
            <Txt w="bold" size={14}>Número de celular</Txt>
            <PillInput prefix="+57" big height={58} value={phone} onChangeText={(t) => setPhone(t.replace(/[^\d ]/g, ""))} keyboardType="phone-pad"
              placeholder="Ej: 315 444 0099" editable={!busy} accessibilityLabel="Número de celular" autoFocus={wide}
              onSubmitEditing={sendCode} returnKeyType="send" autoComplete="tel-national" />
          </View>
          <Tap accessibilityRole="button" accessibilityLabel="Enviarme el código por SMS" disabled={!!busy} onPress={sendCode} style={[s.primary, !!busy && { opacity: 0.7 }]}>
            <Txt w="bold" size={16} color={colors.onDark}>{busy === "code" ? "Enviando…" : "Enviarme el código"}</Txt>
            {busy !== "code" ? <Icon name="arrowRight" color={colors.lima} size={18} width={2.4} /> : null}
          </Tap>
          <View style={s.note}>
            <Icon name="check" color={colors.selva} size={18} width={2.4} />
            <Txt size={14} color={colors.textMuted} style={{ flex: 1, lineHeight: 20 }}>
              <Txt w="bold" size={14}>¿Primera vez?</Txt> Escribe tu número y creamos tu cuenta gratis, sin tarjeta.
            </Txt>
          </View>
        </>
      ) : (
        <>
          <Tap accessibilityRole="button" accessibilityLabel="Cambiar número" onPress={() => { setCodeSent(false); setCode(""); setMessage(undefined); }}
            style={{ alignSelf: "flex-start", minHeight: 32, justifyContent: "center" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Icon name="back" color={colors.link} size={16} width={2.4} /><Txt w="bold" size={14} color={colors.link}>Cambiar número</Txt></View>
          </Tap>
          <View style={{ gap: 8 }}>
            <Txt w="extrabold" size={34} style={{ letterSpacing: -0.9, lineHeight: 38 }}>Escribe el código</Txt>
            <Txt size={16} color={colors.textMuted}>{`Lo enviamos por SMS al ${formatPhone(normalizePhone(phone) ?? phone)}.`}</Txt>
          </View>
          <CodeBoxes code={code} setCode={setCode} onDone={verify} />
          {devCode ? (
            <View style={s.dev}>
              <Icon name="info" color={colors.warn} size={20} />
              <Txt w="bold" size={14} color={colors.warn} style={{ flex: 1 }}>{`Modo desarrollo: tu código es ${devCode}. En producción llega por SMS.`}</Txt>
            </View>
          ) : null}
          <Tap accessibilityRole="button" accessibilityLabel="Entrar" disabled={!!busy || code.length !== 6} onPress={verify}
            style={[s.primary, (!!busy || code.length !== 6) && { opacity: 0.55 }]}>
            <Txt w="bold" size={16} color={colors.onDark}>{busy === "verify" ? "Verificando…" : "Entrar"}</Txt>
          </Tap>
          <Tap accessibilityRole="button" accessibilityLabel="Pedir otro código" disabled={!!busy} onPress={sendCode} style={{ alignSelf: "center", minHeight: 44, justifyContent: "center" }}>
            <Txt size={14} color={colors.textMuted}>¿No llegó? <Txt w="bold" size={14} color={colors.link}>Pedir otro código</Txt></Txt>
          </Tap>
        </>
      )}
      {message ? <StatusCard icon={message.tone === "ok" ? "check" : "alert"} tone={message.tone} title={message.text} /> : null}
      <View style={s.legal}>
        <Txt size={13} color={colors.textMuted}>
          Al ingresar aceptas los <LinkText url={`${SITE}/terminos.html`}>términos</LinkText> y la{" "}
          <LinkText url={`${SITE}/privacidad.html`}>política de datos</LinkText>.
        </Txt>
      </View>
    </View>
  );

  if (wide) {
    return (
      <View style={{ flex: 1, flexDirection: "row", backgroundColor: colors.crema }}>
        <PhotoPanel />
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 48 }} keyboardShouldPersistTaps="handled">
          {form}
          <BackToSite />
        </ScrollView>
      </View>
    );
  }

  // Pantalla angosta (tableta en vertical o ventana chica): foto arriba, formulario y luego las tiendas.
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.crema }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
      <View style={{ height: 230, justifyContent: "flex-end", padding: 22, overflow: "hidden" }}>
        <Photo />
        <Shade />
        <Txt w="extrabold" size={26} color="#fff" style={{ lineHeight: 30, letterSpacing: -0.6 }}>
          Tu finca, <Txt w="extrabold" size={26} color={colors.lima}>también en pantalla grande.</Txt>
        </Txt>
      </View>
      <View style={{ padding: 22, alignItems: "center" }}>{form}</View>
      <View style={{ padding: 22, paddingTop: 0, alignItems: "center" }}>
        <View style={[s.appCard, { maxWidth: 420, width: "100%" }]}>
          <Txt w="extrabold" size={18} color="#fff">Lleva TrazAgro al potrero</Txt>
          <Txt size={14} color={colors.onDarkMuted}>Descarga la app gratis. Funciona sin señal.</Txt>
          <StoreBadges />
        </View>
        <BackToSite />
      </View>
    </ScrollView>
  );
}

/** Lado izquierdo en computador: foto real, el mensaje y el QR con las tiendas. */
function PhotoPanel() {
  return (
    <View style={{ flex: 1.15, justifyContent: "flex-end", padding: 48, overflow: "hidden" }}>
      <Photo />
      <Shade />
      <View style={{ maxWidth: 560, gap: 14 }}>
        <View style={s.kicker}><View style={s.dot} /><Txt w="bold" size={12} color={colors.lima} style={{ letterSpacing: 1.6 }}>PLATAFORMA WEB</Txt></View>
        <Txt w="extrabold" size={46} color="#fff" style={{ lineHeight: 48, letterSpacing: -1.4 }}>
          Lo que registras en el potrero, <Txt w="extrabold" size={46} color={colors.lima}>aquí en tu computador.</Txt>
        </Txt>
        <Txt size={18} color="rgba(255,255,255,0.9)" style={{ lineHeight: 26 }}>
          Reportes, costos y el historial de cada animal en pantalla grande. Lo que tu equipo anota en el celular aparece aquí solo.
        </Txt>
        <View style={s.appCard}>
          <DownloadQr size={112} />
          <View style={{ flex: 1, minWidth: 220, gap: 6 }}>
            <Txt w="extrabold" size={19} color="#fff">Lleva TrazAgro al potrero</Txt>
            <Txt size={14} color={colors.onDarkMuted} style={{ lineHeight: 20 }}>Escanea el código con tu celular y descarga la app gratis. Funciona sin señal.</Txt>
            <View style={{ marginTop: 6 }}><StoreBadges /></View>
          </View>
        </View>
      </View>
    </View>
  );
}

/** Foto real de un ganadero con su celular (la misma de "Cómo funciona" en la página web), de fondo y recortada al espacio. */
function Photo() {
  return (
    <Image source={require("../../assets/web/ingresar-ganadero.webp")} resizeMode="cover" style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]}
      accessibilityLabel="Joven ganadero con sombrero sonriendo con su celular en la mano" />
  );
}

/** Degradado oscuro de abajo hacia arriba para que el texto blanco se lea sobre la foto. */
function Shade() {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="sombra" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#08240C" stopOpacity="0.15" />
          <Stop offset="0.45" stopColor="#08240C" stopOpacity="0.45" />
          <Stop offset="1" stopColor="#08240C" stopOpacity="0.94" />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#sombra)" />
    </Svg>
  );
}

function Brand() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 }} accessibilityRole="image" accessibilityLabel="TrazAgro">
      <Image source={require("../../assets/web/icono.png")} style={{ width: 46, height: 46, borderRadius: 12 }} />
      <Image source={require("../../assets/web/logotipo.png")} style={{ width: 157, height: 32 }} resizeMode="contain" />
    </View>
  );
}

function BackToSite() {
  return (
    <Tap accessibilityRole="link" accessibilityLabel="Volver a trazagro.com" onPress={() => Linking.openURL(SITE)} style={{ marginTop: 28, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Icon name="back" color={colors.textMuted} size={16} /><Txt w="semibold" size={14} color={colors.textMuted}>Volver a trazagro.com</Txt>
    </Tap>
  );
}

/** Enlace dentro de un párrafo (onPress en Text funciona en web y en celular). */
function LinkText({ url, children }: { url: string; children: string }) {
  return (
    <Text accessibilityRole="link" onPress={() => Linking.openURL(url)} style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.link, textDecorationLine: "underline" }}>
      {children}
    </Text>
  );
}

/** Seis casillas para el código; un campo invisible encima recibe lo que se escribe o se pega. */
function CodeBoxes({ code, setCode, onDone }: { code: string; setCode: (c: string) => void; onDone: () => void }) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={{ position: "relative" }}>
      <View style={{ flexDirection: "row", gap: 8 }} pointerEvents="none">
        {Array.from({ length: 6 }, (_, i) => {
          const active = focused && (i === code.length || (code.length === 6 && i === 5));
          return (
            <View key={i} style={[s.digit, active && { backgroundColor: colors.card, borderColor: colors.selva }]}>
              <Txt w="extrabold" size={26}>{code[i] ?? ""}</Txt>
            </View>
          );
        })}
      </View>
      <TextInput maxFontSizeMultiplier={1.2} value={code} keyboardType="number-pad" accessibilityLabel="Código de 6 dígitos" autoFocus maxLength={6}
        textContentType="oneTimeCode" autoComplete="sms-otp" caretHidden onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))} onSubmitEditing={onDone}
        style={[StyleSheet.absoluteFill, { color: "transparent", fontFamily: fonts.bold, fontSize: 1, opacity: Platform.OS === "web" ? 0.01 : 0.02 } as never]} />
    </View>
  );
}

function formatPhone(p: string) {
  const d = p.replace(/\D/g, "").slice(-10);
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : p;
}

const s = StyleSheet.create({
  primary: { height: 58, borderRadius: 29, backgroundColor: colors.selva, flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "center" },
  note: { flexDirection: "row", gap: 10, alignItems: "flex-start", padding: 14, borderRadius: radius.md, backgroundColor: colors.greenSoft },
  dev: { flexDirection: "row", gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: colors.warnSoft, alignItems: "flex-start" },
  digit: { flex: 1, height: 62, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 2, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  legal: { marginTop: 6, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.line },
  appCard: { flexDirection: "row", flexWrap: "wrap", gap: 18, alignItems: "center", marginTop: 10, padding: 18, borderRadius: radius.lg, backgroundColor: "rgba(8,36,12,0.72)", borderWidth: 1, borderColor: "rgba(174,213,129,0.3)" },
  kicker: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 99, backgroundColor: "rgba(174,213,129,0.16)", borderWidth: 1, borderColor: "rgba(174,213,129,0.45)" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.lima },
});
