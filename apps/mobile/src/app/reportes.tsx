import { useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { colors, shadow, shortDate, todayDay, radius } from "@trazagro/shared";
import { icaChecks } from "../db/finca";
import { getPref, loadFarmBundle, setPref } from "../db/repo";
import { saveFile, shareFile, type OutFile } from "../lib/files";
import { useFarm, useFarmId } from "../lib/farm";
import { buildReport, PERIODS, reportHtml, REPORTS, type Period, type ReportKind } from "../lib/reports";
import { useDbQuery } from "../lib/useDb";
import { Icon, type IconName } from "../ui/Icon";
import { Banner, Chip, GreenHeader, Kicker, Sheet, Txt } from "../ui/kit";
import { Rise, Tap } from "../ui/motion";
import { CapsTitle, TINT, type Tint } from "../ui/finca/parts";
import { appQr, logoDataUri } from "../lib/brand";
import { reportXlsx } from "../lib/excel";

const TILES: { kind: ReportKind; icon: IconName; tint: Tint }[] = [
  { kind: "hato", icon: "tag", tint: "g" },
  { kind: "sanidad", icon: "syringe", tint: "g" },
  { kind: "metricas", icon: "chart", tint: "g" },
  { kind: "finanzas", icon: "money", tint: "e" },
  { kind: "leche", icon: "milk", tint: "g" },
  { kind: "pesajes", icon: "scale", tint: "g" },
  { kind: "reproduccion", icon: "heart", tint: "r" },
  { kind: "insumos", icon: "box", tint: "e" },
];

type Format = "pdf" | "csv";
interface Recent { kind: ReportKind; date: string; file: "PDF" | "CSV" }

/**
 * Reportes.dc + SheetExportar.dc: ICA card, one tile per report and the export sheet. Every report comes out as a
 * branded PDF or as an Excel sheet, for the period the person picks (reports that are a picture of today have none),
 * and can be shared (WhatsApp, correo…) or downloaded to the phone.
 */
export default function ReportesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const farmId = useFarmId();
  const money = useFarm().can("movements");
  const today = todayDay();
  const [done, setDone] = useState<string>();
  const [picked, setPicked] = useState<ReportKind>();
  const [format, setFormat] = useState<Format>("pdf");
  const [period, setPeriod] = useState<Period>("3");
  const [onlyActive, setOnlyActive] = useState(true);
  const [busy, setBusy] = useState<"share" | "save">();
  const [error, setError] = useState<string>();
  const { data, reload } = useDbQuery(async (d) => {
    const b = await loadFarmBundle(d, farmId);
    let recent: Recent[] = [];
    try { recent = JSON.parse((await getPref(d, `reportes:${farmId}`)) ?? "[]") as Recent[]; } catch { /* corrupt: start over */ }
    return { ica: b.farm ? icaChecks(b, todayDay()) : undefined, recent };
  }, [farmId]);
  const meta = picked ? REPORTS[picked] : undefined;

  function open(kind: ReportKind) {
    setError(undefined);
    setPicked(kind);
  }

  async function run(how: "share" | "save") {
    if (!picked) return;
    setBusy(how);
    setError(undefined);
    setDone(undefined);
    try {
      const r = await buildReport(db, farmId, picked, period, { onlyActive });
      if (!r) return;
      const out: OutFile = format === "pdf" ? { kind: "pdf", name: `${r.fileBase}.pdf`, html: reportHtml(r, { logo: await logoDataUri(), qrApp: await appQr() }) } : { kind: "xlsx", name: `${r.fileBase}.xlsx`, base64: await reportXlsx(r) };
      const res = how === "share" ? await shareFile(out, r.title) : await saveFile(out, r.title);
      if (res === "cancelled") return;
      const list = [{ kind: picked, date: today, file: format === "pdf" ? "PDF" : "CSV" } as Recent, ...(data?.recent ?? [])].slice(0, 5);
      await setPref(db, `reportes:${farmId}`, JSON.stringify(list));
      setPicked(undefined);
      setDone(res === "downloaded" ? `${r.title}: descargado` : `${r.title}: listo para enviar`);
      reload();
    } catch {
      setError("No se pudo preparar el reporte. Intenta de nuevo.");
    } finally {
      setBusy(undefined);
    }
  }

  const web = Platform.OS === "web";

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <GreenHeader back waveHeight={40} title="Reportes">
          <Txt size={14} color={colors.onDarkMuted} style={{ marginTop: 2 }}>En PDF o Excel, para el banco, el comité o tu control.</Txt>
        </GreenHeader>
        <View style={s.main}>
          {done ? <Rise><Banner icon="check" tone="ok" title={done} /></Rise> : null}
          <Rise index={0}>
            <Tap accessibilityRole="link" accessibilityLabel="Cumplimiento ICA" onPress={() => router.push("/ica")} style={s.ica}>
              <View style={s.icaIcon}><Icon name="report" color={colors.onDark} size={24} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt w="extrabold" size={16} color={colors.onDark}>Cumplimiento ICA</Txt>
                <Txt size={13} color={colors.onDarkMuted}>
                  {data?.ica ? `${data.ica.ok} de ${data.ica.checks.length} al día · ${data.ica.pending === 1 ? "1 novedad por reportar" : `${data.ica.pending} novedades por reportar`}` : "Novedades para reportar al ICA"}
                </Txt>
              </View>
              <View style={s.icaBtn}><Txt w="extrabold" size={13} color={colors.selva}>Abrir</Txt></View>
            </Tap>
          </Rise>

          <Rise index={1} style={s.grid}>
            {TILES.filter((t) => money || !REPORTS[t.kind].money).map((t) => (
              <View key={t.kind} style={s.cell}>
                <Tap accessibilityRole="button" accessibilityLabel={REPORTS[t.kind].name} onPress={() => open(t.kind)} style={s.tile}>
                  <View style={[s.tileIcon, { backgroundColor: TINT[t.tint][0] }]}><Icon name={t.icon} color={TINT[t.tint][1]} size={20} /></View>
                  <Txt w="extrabold" size={14} style={{ lineHeight: 17 }}>{REPORTS[t.kind].name}</Txt>
                  <Txt size={12} color={colors.textMuted}>{REPORTS[t.kind].sub}</Txt>
                </Tap>
              </View>
            ))}
          </Rise>

          {data?.recent.length ? (
            <Rise index={2} style={{ gap: 8 }}>
              <CapsTitle>GENERADOS HACE POCO</CapsTitle>
              {data.recent.map((r, i) => (
                <Tap key={`${r.kind}${r.date}${i}`} accessibilityRole="button" accessibilityLabel={`Volver a generar ${REPORTS[r.kind]?.name ?? "reporte"}`}
                  onPress={() => { setFormat(r.file === "PDF" ? "pdf" : "csv"); open(r.kind); }} style={s.recent}>
                  <View style={[s.fileTag, { backgroundColor: r.file === "CSV" ? colors.greenSoft : colors.dangerSoft }]}>
                    <Txt w="extrabold" size={11} color={r.file === "CSV" ? colors.selva : colors.urgentText}>{r.file === "CSV" ? "XLS" : "PDF"}</Txt>
                  </View>
                  <Txt w="bold" size={14} style={{ flex: 1 }}>{REPORTS[r.kind]?.name ?? "Reporte"}</Txt>
                  <Txt size={12} color={colors.textMuted}>{shortDate(r.date, today)}</Txt>
                </Tap>
              ))}
            </Rise>
          ) : null}
          <Txt size={12} color={colors.textMuted} style={{ textAlign: "center", lineHeight: 18 }}>El Excel abre en Excel o Google Sheets para editarlo. El PDF lleva el logo y está listo para imprimir.</Txt>
        </View>
      </ScrollView>

      <Sheet open={!!picked} onClose={() => setPicked(undefined)} title={meta?.name ?? ""}>
        {meta ? (
          <View style={{ gap: 16 }}>
            <View style={{ marginTop: -10 }}><Kicker color={colors.pasto}>EXPORTAR</Kicker></View>
            <View style={{ gap: 8 }}>
              <Txt w="bold" size={13}>Formato</Txt>
              <View role="radiogroup" accessibilityLabel="Formato" style={{ flexDirection: "row", gap: 10 }}>
                {([["pdf", "PDF", "Con logo, para imprimir"], ["csv", "Excel", "Para editar"]] as const).map(([id, label, sub]) => (
                  <Tap key={id} accessibilityRole="radio" accessibilityState={{ selected: format === id }} aria-checked={format === id} accessibilityLabel={`${label}: ${sub}`}
                    onPress={() => setFormat(id)} style={[s.format, format === id && s.formatOn]}>
                    <Txt w="extrabold" size={16} color={format === id ? colors.selva : colors.text}>{label}</Txt>
                    <Txt w="semibold" size={12} color={format === id ? colors.selva : colors.textMuted}>{sub}</Txt>
                  </Tap>
                ))}
              </View>
            </View>
            <View style={{ gap: 8 }}>
              <Txt w="bold" size={13}>Periodo</Txt>
              {meta.snapshot ? (
                <View style={s.period}>
                  <Icon name="calendar" color={colors.textMuted} size={20} />
                  <Txt w="semibold" size={15} style={{ flex: 1 }}>{picked === "insumos" ? "Existencias de hoy" : "Hoy · todo el hato"}</Txt>
                </View>
              ) : null}
              {!meta.snapshot || picked === "insumos" ? (
                <View style={s.chips}>
                  {PERIODS.map((p) => <Chip key={p.id} label={picked === "insumos" ? `Consumo · ${p.label.toLowerCase()}` : p.label} active={period === p.id} onPress={() => setPeriod(p.id)} />)}
                </View>
              ) : null}
            </View>
            {picked === "hato" ? (
              <Tap accessibilityRole="checkbox" aria-checked={onlyActive} accessibilityState={{ checked: onlyActive }} accessibilityLabel="Solo animales activos"
                onPress={() => setOnlyActive(!onlyActive)} style={s.check}>
                <View style={[s.box, onlyActive && { backgroundColor: colors.link, borderColor: colors.link }]}>{onlyActive ? <Icon name="check" color={colors.onDark} size={16} width={3} /> : null}</View>
                <Txt size={15} style={{ flex: 1 }}>Solo animales activos (sin vendidos ni muertos)</Txt>
              </Tap>
            ) : null}
            {error ? <Banner icon="alert" tone="danger" title={error} /> : null}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Tap accessibilityRole="button" accessibilityLabel="Compartir" disabled={!!busy} onPress={() => run("share")} style={[s.btn, { backgroundColor: colors.limaSoft }]}>
                <Icon name="share" color={colors.selva} size={18} />
                <Txt w="bold" size={15} color={colors.selva}>{busy === "share" ? "Preparando…" : "Compartir"}</Txt>
              </Tap>
              <Tap accessibilityRole="button" accessibilityLabel="Descargar" disabled={!!busy} onPress={() => run("save")} style={[s.btn, { backgroundColor: colors.selva }]}>
                <Icon name="download" color={colors.lima} size={18} />
                <Txt w="bold" size={15} color={colors.onDark}>{busy === "save" ? "Preparando…" : "Descargar"}</Txt>
              </Tap>
            </View>
            <Txt size={12} color={colors.textMuted}>
              {web ? (format === "pdf" ? "En el computador se abre la impresión: elige “Guardar como PDF”." : "Se descarga el archivo para abrir en Excel.")
                : "Compartir lo manda por WhatsApp o correo. Descargar lo guarda en una carpeta del celular."}
            </Txt>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  main: { paddingTop: 16, paddingHorizontal: 16, gap: 14 },
  ica: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, backgroundColor: colors.selva, borderRadius: radius.lg },
  icaIcon: { width: 50, height: 50, borderRadius: 25, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  icaBtn: { height: 36, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.card, justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 },
  cell: { width: "48.5%" },
  tile: { backgroundColor: colors.card, borderRadius: radius.md, padding: 14, gap: 8, minHeight: 140, ...shadow },
  tileIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  recent: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: colors.card, borderRadius: radius.md, ...shadow },
  fileTag: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8 },
  format: { flex: 1, minHeight: 68, borderRadius: radius.md, borderWidth: 2, borderColor: colors.grip, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 6 },
  formatOn: { backgroundColor: colors.greenSoft, borderColor: colors.link },
  period: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.grip },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  check: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.control, alignItems: "center", justifyContent: "center" },
  btn: { flex: 1, height: 54, borderRadius: 27, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
});
