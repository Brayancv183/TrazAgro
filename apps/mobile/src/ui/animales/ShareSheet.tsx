import { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { colors, radius } from "@trazagro/shared";
import { shareText } from "../../lib/share";
import { Icon } from "../Icon";
import { Button, Field, Sheet, Txt } from "../kit";
import { Tap } from "../motion";
import { FlexTap, SegTabs } from "./parts";

export type SharePart = "id" | "salud" | "peso" | "repro" | "docs";
const PARTS: [SharePart, string][] = [["id", "Identificación, raza y edad"], ["salud", "Vacunas y tratamientos"], ["peso", "Pesajes"], ["repro", "Partos y familia"], ["docs", "Documentos adjuntos"]];

type Mode = "ficha" | "app";

/**
 * "Compartir a Miel #00123". PDF: the whole ficha (with the chosen parts) as a PDF to send or save.
 * Enlace: a read-only page on the server with the same ficha, valid 30 days (needs an account and the farm synced).
 * A un usuario TrazAgro: the buyer's phone (and price); the buyer accepts it with its whole history and here it stays as sold.
 */
export function ShareSheet({ open, onClose, title, docs = 0, onPdf, onLink, onRevoke, onMoveFarm, onTransfer }: {
  open: boolean; onClose: () => void; title: string;
  /** How many documents (certificado de pureza…) the animal has: they go inside the PDF unless unticked. */
  docs?: number;
  /** `warning`: something that stayed out of the PDF, shown to the person. */
  onPdf: (parts: Set<SharePart>) => Promise<{ result: "shared" | "downloaded" | "cancelled"; warning?: string }>;
  /** Returns the link, or throws an Error whose message is shown to the person. */
  /** Only the owner or an admin get links (undefined: the button is not shown). */
  onLink?: () => Promise<{ url: string; expiresAt: string }>;
  /** Ends every link already sent for this animal; returns how many. */
  onRevoke?: () => Promise<number>;
  onMoveFarm?: () => void;
  /** Offers the animal to the buyer. Throws an Error whose message is shown. Missing when the person can't sell it. */
  onTransfer?: (phone: string, price?: number) => Promise<void>;
}) {
  const [buyer, setBuyer] = useState("");
  const [price, setPrice] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [mode, setMode] = useState<Mode>("ficha");
  const [inc, setInc] = useState<Set<SharePart>>(new Set(["id", "salud", "peso", "repro", "docs"]));
  const shown = PARTS.filter(([k]) => k !== "docs" || docs > 0);
  const [busy, setBusy] = useState<"pdf" | "link">();
  const [link, setLink] = useState<{ url: string; expiresAt: string; copied: boolean }>();
  const [error, setError] = useState<string>();
  const [pdfDone, setPdfDone] = useState<"shared" | "downloaded">();
  const [revoked, setRevoked] = useState<number>();
  // A new opening starts clean (reset during render when `open` turns true).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) { setLink(undefined); setRevoked(undefined); setError(undefined); setPdfDone(undefined); setBusy(undefined); setSent(false); setBuyer(""); setPrice(""); }
  }
  const toggle = (k: SharePart) => { const n = new Set(inc); if (n.has(k)) n.delete(k); else n.add(k); setInc(n); };

  async function pdf() {
    setError(undefined);
    setBusy("pdf");
    try {
      const { result, warning } = await onPdf(inc);
      if (result !== "cancelled") setPdfDone(result);
      setError(warning);
    } catch {
      setError("No se pudo crear el PDF. Intenta de nuevo.");
    } finally {
      setBusy(undefined);
    }
  }

  async function revoke() {
    if (!onRevoke) return;
    setError(undefined);
    setBusy("link");
    try {
      setRevoked(await onRevoke());
      setLink(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron anular los enlaces.");
    } finally {
      setBusy(undefined);
    }
  }

  async function copyLink() {
    if (!onLink) return;
    setError(undefined);
    setBusy("link");
    try {
      const l = link ?? (await onLink());
      await Clipboard.setStringAsync(l.url);
      setLink({ ...l, copied: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo crear el enlace.");
    } finally {
      setBusy(undefined);
    }
  }

  async function transfer() {
    if (!onTransfer) return;
    setError(undefined);
    setSending(true);
    try {
      const n = Number(price.replace(/\D/g, ""));
      await onTransfer(buyer, n > 0 ? n : undefined);
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo enviar.");
    } finally {
      setSending(false);
    }
  }

  const until = link ? new Date(link.expiresAt).toLocaleDateString("es-CO", { day: "numeric", month: "short" }) : "";

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <View style={{ gap: 12 }}>
        <SegTabs<Mode> bg={colors.tint} value={mode} onChange={setMode} tabs={[{ id: "ficha", label: "PDF o enlace" }, { id: "app", label: "A un usuario TrazAgro" }]} />
        {mode === "app" ? (
          <View style={{ gap: 12 }}>
            <View style={s.soon}>
              <View style={s.soonIcon}><Icon name="users" color={colors.selva} size={22} /></View>
              <View style={{ flex: 1, gap: 4 }}>
                <Txt w="extrabold" size={15}>Pasar el animal al comprador</Txt>
                <Txt size={13} color={colors.textMuted} style={{ lineHeight: 18 }}>
                  Si el comprador usa TrazAgro, le llega el animal con todo su historial (vacunas, pesajes, partos) y lo acepta en su finca. Cuando lo acepte, en la tuya queda como vendido.
                </Txt>
              </View>
            </View>
            {sent ? (
              <View style={s.ok}>
                <Icon name="check" color={colors.selva} size={18} />
                <Txt w="bold" size={13} style={{ flex: 1 }}>Enviado. Cuando el comprador abra TrazAgro con ese celular, le aparece para aceptarlo.</Txt>
              </View>
            ) : onTransfer ? (
              <View style={{ gap: 10 }}>
                <Field label="Celular del comprador" placeholder="300 123 4567" keyboardType="phone-pad" value={buyer} onChangeText={setBuyer} maxLength={16} />
                <Field label="Precio de venta (opcional)" placeholder="$ 0" keyboardType="number-pad" value={price.replace(/\B(?=(\d{3})+(?!\d))/g, ".")} onChangeText={(t) => setPrice(t.replace(/\D/g, ""))} maxLength={13} />
                <Button label={sending ? "Enviando…" : "Pasar al comprador"} icon="users" disabled={sending || buyer.replace(/\D/g, "").length < 10} onPress={transfer} />
              </View>
            ) : (
              <Txt size={13} color={colors.textMuted}>Tu rol no permite vender animales de esta finca.</Txt>
            )}
            {error ? (
              <View style={s.err}><Icon name="alert" color={colors.danger} size={18} /><Txt w="semibold" size={13} color={colors.danger} style={{ flex: 1 }}>{error}</Txt></View>
            ) : null}
            {onMoveFarm ? (
              <Tap accessibilityRole="button" accessibilityLabel="Pasar a otra de mis fincas" onPress={onMoveFarm} style={s.move}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt w="bold" size={15}>¿Pasa a otra de tus fincas?</Txt>
                  <Txt size={12} color={colors.textMuted}>Se mueve con todo su historial</Txt>
                </View>
                <Txt w="bold" size={14} color={colors.selva}>Pasar ›</Txt>
              </Tap>
            ) : null}
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <View accessibilityLabel="Qué incluir en el PDF" style={s.parts}>
              {shown.map(([k, name], i) => {
                const label = k === "docs" ? `${name} (${docs})` : name;
                const on = inc.has(k);
                return (
                  <Tap key={k} accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: on }} aria-checked={on} onPress={() => toggle(k)}
                    style={[s.part, i < shown.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.divider }]}>
                    <Txt w="semibold" size={14} style={{ flex: 1 }}>{label}</Txt>
                    <View style={[s.box, on && { backgroundColor: colors.selva, borderWidth: 0 }]}>{on ? <Icon name="check" color={colors.onDark} size={14} width={3} /> : null}</View>
                  </Tap>
                );
              })}
            </View>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <FlexTap accessibilityRole="button" accessibilityLabel="Descargar PDF" disabled={!shown.some(([k]) => inc.has(k)) || !!busy} onPress={pdf} style={[s.btn, { backgroundColor: colors.selva }]}>
                <Icon name="report" color={colors.lima} size={18} />
                <Txt w="bold" size={15} color={colors.onDark}>{busy === "pdf" ? "Creando…" : "Descargar PDF"}</Txt>
              </FlexTap>
              {onLink ? (
                <FlexTap accessibilityRole="button" accessibilityLabel="Copiar enlace" disabled={!!busy} onPress={copyLink} style={[s.btn, { backgroundColor: colors.limaSoft }]}>
                  <Icon name={link?.copied ? "check" : "share"} color={colors.selva} size={18} />
                  <Txt w="bold" size={15} color={colors.selva}>{busy === "link" ? "Un momento…" : link?.copied ? "Copiado" : "Copiar enlace"}</Txt>
                </FlexTap>
              ) : null}
            </View>
            {pdfDone ? (
              <View style={s.ok}><Icon name="check" color={colors.selva} size={18} /><Txt size={13} color={colors.selva} style={{ flex: 1 }}>
                {pdfDone === "shared" ? "PDF listo. Envíalo por WhatsApp, correo o guárdalo." : "Se abrió la impresión: elige “Guardar como PDF”."}
              </Txt></View>
            ) : null}
            {link ? (
              <View style={s.linkBox}>
                <Txt size={13} color={colors.textMuted}>{`Enlace de solo lectura, válido hasta el ${until}:`}</Txt>
                <Txt w="bold" size={13} numberOfLines={2}>{link.url}</Txt>
                {Platform.OS !== "web" ? (
                  <Tap accessibilityRole="button" accessibilityLabel="Enviar enlace" onPress={() => shareText(title, link.url).catch(() => {})} style={{ minHeight: 40, justifyContent: "center", alignSelf: "flex-start" }}>
                    <Txt w="bold" size={14} color={colors.link}>Enviar enlace ›</Txt>
                  </Tap>
                ) : null}
              </View>
            ) : null}
            {revoked !== undefined ? (
              <View style={s.ok}><Icon name="check" color={colors.selva} size={18} /><Txt size={13} color={colors.selva} style={{ flex: 1 }}>
                {revoked ? `Listo: ${revoked === 1 ? "el enlace ya no abre" : `los ${revoked} enlaces ya no abren`}.` : "Este animal no tenía enlaces activos."}
              </Txt></View>
            ) : null}
            {error ? <View style={s.err}><Icon name="alert" color={colors.danger} size={18} /><Txt size={13} color={colors.danger} style={{ flex: 1 }}>{error}</Txt></View> : null}
            <Txt size={12} color={colors.textMuted}>
              {onLink
                ? "El PDF lleva la ficha completa con lo que marques. El enlace abre la misma ficha en cualquier celular o computador, sin instalar nada; nombra los documentos, pero no los adjunta."
                : "El PDF lleva la ficha completa con lo que marques. Los enlaces los crea el dueño o un administrador de la finca."}
            </Txt>
            {onRevoke ? (
              <Tap accessibilityRole="button" accessibilityLabel="Anular los enlaces de este animal" disabled={!!busy} onPress={revoke} style={{ alignSelf: "center", padding: 8 }}>
                <Txt w="semibold" size={13} color={colors.danger} style={{ textDecorationLine: "underline" }}>¿Lo enviaste a quien no era? Anular sus enlaces</Txt>
              </Tap>
            ) : null}
          </View>
        )}
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  btn: { height: 54, borderRadius: 27, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 10 },
  soon: { flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.tint },
  soonIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.limaSoft, alignItems: "center", justifyContent: "center" },
  move: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 2, borderColor: colors.line },
  parts: { backgroundColor: colors.crema, borderRadius: radius.md, paddingVertical: 2, paddingHorizontal: 14 },
  part: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.control, alignItems: "center", justifyContent: "center" },
  ok: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: radius.sm, backgroundColor: colors.limaSoft },
  err: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: radius.sm, backgroundColor: colors.dangerSoft },
  linkBox: { gap: 4, padding: 12, borderRadius: 16, backgroundColor: colors.crema },
});
