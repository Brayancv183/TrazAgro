import { useMemo, useState } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { animalLabel, canManageTeam, colors, fichasHtml, money, plural, todayDay, type Animal, radius } from "@trazagro/shared";
import { listAnimals, listFarmEvents, listLots, listProducts } from "../../db/repo";
import { api, ApiError } from "../../lib/api";
import { appQr, logoDataUri, photoDataUri } from "../../lib/brand";
import { listPhotos } from "../../db/photos";
import { failedText, paperFiles } from "../../lib/papers";
import { pdfInvite } from "../../lib/referral";
import { useFarm, useFarmId } from "../../lib/farm";
import { sharePdf } from "../../lib/pdf";
import { loadSession } from "../../lib/session";
import { useDbQuery } from "../../lib/useDb";
import { runSync } from "../../sync/engine";
import { Icon } from "../../ui/Icon";
import { Banner, Button, Chip, EarTag, Empty, Field, GreenHeader, Sheet, tagTone, Txt } from "../../ui/kit";
import { Rise, Tap } from "../../ui/motion";

const dots = (t: string) => t.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/**
 * "Compartir varios": pick several animals (or a whole lot in one tap) and send them together, as one PDF with a
 * summary and each ficha, or passed to another TrazAgro user, like selling a lot. `lotId` opens with that lot chosen.
 */
export default function CompartirVariosScreen() {
  // A lot from Lotes, or the animals ticked in the computer's table (comma separated).
  const { lotId, ids } = useLocalSearchParams<{ lotId?: string; ids?: string }>();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const farmId = useFarmId();
  const { farm, roleOf } = useFarm();
  const today = todayDay();
  const { data } = useDbQuery(async (d) => ({
    animals: await listAnimals(d, farmId), lots: await listLots(d, farmId),
    events: await listFarmEvents(d, farmId), products: await listProducts(d, farmId), photos: await listPhotos(d, farmId),
  }), [farmId]);
  const animals = useMemo(() => data?.animals ?? [], [data]);
  const lots = data?.lots ?? [];
  const [picked, setPicked] = useState<string[] | undefined>();
  // The lot from the address is chosen once the animals load (state set during render, not in an effect).
  if (picked === undefined && data) setPicked(lotId ? animals.filter((a) => a.lotId === lotId).map((a) => a.id) : ids ? ids.split(",").filter((x) => animals.some((a) => a.id === x)) : []);
  const chosen = animals.filter((a) => picked?.includes(a.id));
  const [busy, setBusy] = useState<"pdf" | "send">();
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [selling, setSelling] = useState(false);
  const [buyer, setBuyer] = useState("");
  const [price, setPrice] = useState("");
  const canSell = !farm?.isDemo && canManageTeam(roleOf(farmId));

  const toggle = (id: string) => setPicked((p) => (p?.includes(id) ? p.filter((x) => x !== id) : [...(p ?? []), id]));
  const group = (list: Animal[]) => {
    const ids = list.map((a) => a.id);
    const all = ids.length > 0 && ids.every((id) => picked?.includes(id));
    setPicked((p) => (all ? (p ?? []).filter((x) => !ids.includes(x)) : [...new Set([...(p ?? []), ...ids])]));
  };
  const lotOf = (a: Animal) => lots.find((l) => l.id === a.lotId)?.name;

  async function pdf() {
    if (!data || !chosen.length) return;
    setBusy("pdf");
    setMsg(undefined);
    try {
      const lot = lotId ? lots.find((l) => l.id === lotId) : undefined;
      const allOfLot = !!lot && chosen.length === animals.filter((a) => a.lotId === lot.id).length && chosen.every((a) => a.lotId === lot.id);
      const invite = farm?.isDemo ? undefined : await pdfInvite(db);
      // Each animal's profile photo, as in its ficha: the newest photo of the animal itself, not of an event.
      const profile = new Map<string, string>();
      for (const p of data.photos) if (p.animalId && !p.eventId && !p.doc && !profile.has(p.animalId)) profile.set(p.animalId, p.uri);
      const files = new Map(await Promise.all(chosen.map(async (a) => [a.id, await paperFiles(data.photos.filter((p) => p.animalId === a.id && p.doc))] as const)));
      const html = fichasHtml(await Promise.all(chosen.map(async (a) => {
        const mother = a.motherId ? animals.find((m) => m.id === a.motherId) : undefined;
        const father = a.fatherId ? animals.find((m) => m.id === a.fatherId) : undefined;
        return {
          animal: a, events: data.events.filter((e) => e.animalId === a.id), products: data.products, today, farmName: farm?.name, lotName: lotOf(a),
          motherLabel: mother ? `${mother.name ?? ""}${mother.tagVisual ? ` #${mother.tagVisual}` : ""}`.trim() : undefined,
          fatherLabel: father ? `${father.name ?? ""}${father.tagVisual ? ` #${father.tagVisual}` : ""}`.trim() : undefined,
          photo: await photoDataUri(profile.get(a.id)),
          papers: files.get(a.id)?.papers,
        };
      })), { today, farmName: farm?.name, title: allOfLot ? `Lote ${lot.name}` : undefined, logo: await logoDataUri(), qrApp: await appQr(invite?.url), invite });
      const r = await sharePdf(html, `Fichas de ${plural(chosen.length, "animal", "animales")}`, chosen.flatMap((a) => files.get(a.id)?.pdfs ?? []));
      const missing = failedText(chosen.flatMap((a) => (files.get(a.id)?.failed ?? []).map((x) => `${x} de ${animalLabel(a)}`)));
      if (r !== "cancelled") setMsg({ ok: !missing, text: [r === "downloaded" ? "Se abrió el PDF: elige «Guardar como PDF»." : "PDF listo para enviar.", missing].filter(Boolean).join(" ") });
    } catch {
      setMsg({ ok: false, text: "No se pudo crear el PDF. Intenta de nuevo." });
    }
    setBusy(undefined);
  }

  /** One pass per animal, all to the same buyer and at the same price each. Stops if there is no signal. */
  async function send() {
    const s = await loadSession();
    if (!s) return setMsg({ ok: false, text: "Inicia sesión en Cuenta y respaldo para pasar animales." });
    setBusy("send");
    setMsg(undefined);
    await runSync(db, s.token).catch(() => undefined);
    const each = Number(price.replace(/\D/g, "")) || undefined;
    let sent = 0;
    const problems: string[] = [];
    for (const a of chosen) {
      try {
        await api.transfer(s.token, farmId, a.id, buyer, each);
        sent += 1;
      } catch (e) {
        if (e instanceof ApiError && e.status === 0) { problems.push("Sin señal: pasar animales necesita internet."); break; }
        problems.push(`${animalLabel(a)}: ${e instanceof Error ? e.message : "no se pudo"}`);
      }
    }
    setBusy(undefined);
    setSelling(false);
    setMsg(problems.length
      ? { ok: false, text: `${sent ? `Se ${sent === 1 ? "pasó 1 animal" : `pasaron ${sent} animales`}. ` : ""}${problems.slice(0, 3).join(" · ")}` }
      : { ok: true, text: `Se ${sent === 1 ? "pasó 1 animal" : `pasaron ${sent} animales`}. Cuando el comprador abra TrazAgro con ese celular, los recibe todos de una vez; en tu finca quedan como vendidos.` });
    if (sent) setPicked([]);
  }

  const total = (Number(price.replace(/\D/g, "")) || 0) * chosen.length;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ paddingBottom: 150 + insets.bottom }} keyboardShouldPersistTaps="handled">
        <GreenHeader back waveHeight={40} title="Compartir varios"
          kicker={`${plural(chosen.length, "ELEGIDO", "ELEGIDOS")} · ${farm?.name.toUpperCase() ?? ""}`} />
        <View style={s.main}>
          <Txt size={14} color={colors.textMuted}>Elige los animales, o un lote entero de un toque, y mándalos juntos en un PDF o pásalos a otro usuario de TrazAgro.</Txt>
          {msg ? <Rise><Banner icon={msg.ok ? "check" : "alert"} tone={msg.ok ? "ok" : "warn"} title={msg.text} /></Rise> : null}

          <View style={s.chips}>
            <Chip label={`Todos (${animals.length})`} active={!!animals.length && chosen.length === animals.length} onPress={() => group(animals)} />
            {lots.map((l) => {
              const inLot = animals.filter((a) => a.lotId === l.id);
              if (!inLot.length) return null;
              return <Chip key={l.id} label={`${l.name} (${inLot.length})`} active={inLot.every((a) => picked?.includes(a.id))} onPress={() => group(inLot)} />;
            })}
          </View>

          {data && !animals.length ? <Empty title="Sin animales" text="Registra animales para poder compartirlos." /> : null}
          {animals.map((a, i) => {
            const on = !!picked?.includes(a.id);
            return (
              <Rise key={a.id} index={Math.min(i, 12)}>
                <Tap accessibilityRole="checkbox" aria-checked={on} accessibilityState={{ checked: on }} accessibilityLabel={animalLabel(a)}
                  onPress={() => toggle(a.id)} style={[s.row, on && s.rowOn]}>
                  <EarTag code={a.tagVisual} size={34} tone={tagTone(a.sex)} />
                  <View style={{ flex: 1 }}>
                    <Txt w="bold" size={16} numberOfLines={1}>{animalLabel(a)}</Txt>
                    <Txt size={13} color={colors.textMuted} numberOfLines={1}>{[a.sex === "hembra" ? "Hembra" : "Macho", a.breed, lotOf(a) ?? "Sin lote"].filter(Boolean).join(" · ")}</Txt>
                  </View>
                  <View style={[s.check, on && s.checkOn]}>{on ? <Icon name="check" color={colors.onDark} size={16} width={3} /> : null}</View>
                </Tap>
              </Rise>
            );
          })}
        </View>
      </ScrollView>

      <View style={[s.bar, { bottom: 16 + insets.bottom }]}>
        <View style={{ flex: 1 }}>
          <Button kind="soft" icon="download" label={busy === "pdf" ? "Creando…" : "PDF"} disabled={!chosen.length || !!busy} onPress={pdf} />
        </View>
        {canSell ? (
          <View style={{ flex: 1.4 }}>
            <Button icon="users" label="A un usuario" disabled={!chosen.length || !!busy} onPress={() => { setMsg(undefined); setSelling(true); }} />
          </View>
        ) : null}
      </View>

      <Sheet open={selling} onClose={() => setSelling(false)} title={`Pasar ${plural(chosen.length, "animal", "animales")}`}>
        <View style={{ gap: 12 }}>
          <Txt size={13} color={colors.textMuted} style={{ lineHeight: 19 }}>
            Al comprador le llegan con todo su historial (vacunas, pesajes, partos) y los recibe en su finca de un solo toque. Cuando los acepte, en la tuya quedan como vendidos y se anota la venta en Costos.
          </Txt>
          <Field label="Celular del comprador" placeholder="300 123 4567" keyboardType="phone-pad" value={buyer} onChangeText={setBuyer} maxLength={16} />
          <Field label="Precio por animal (opcional)" placeholder="Ej: 2.800.000" keyboardType="number-pad" value={dots(price)} onChangeText={(t) => setPrice(t.replace(/\D/g, ""))} maxLength={13} />
          {total ? <Txt w="bold" size={14} color={colors.selva}>{`Total: ${money(total)} por ${plural(chosen.length, "animal", "animales")}`}</Txt> : null}
          <Button label={busy === "send" ? "Enviando…" : `Pasar ${plural(chosen.length, "animal", "animales")}`} icon="send"
            disabled={!!busy || buyer.replace(/\D/g, "").length < 10} onPress={send} />
        </View>
      </Sheet>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  main: { paddingTop: 16, paddingHorizontal: 16, gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 2, borderColor: colors.line },
  rowOn: { borderColor: colors.selva, backgroundColor: colors.limaSoft },
  check: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.control, alignItems: "center", justifyContent: "center" },
  checkOn: { backgroundColor: colors.selva, borderColor: colors.selva },
  bar: { position: "absolute", left: 16, right: 16, flexDirection: "row", gap: 10, padding: 8, borderRadius: 32, backgroundColor: colors.card, shadowColor: colors.selvaDeep, shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
});
