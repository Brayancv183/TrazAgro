import XLSX from "xlsx-js-style";
import { docCode, shortDate, todayDay } from "@trazagro/shared";
import type { Report } from "./reports";

const GREEN = "1B5E20", TINT = "F1F7EC", BORDER = "C9D3C2", GREY = "5B635E";
const thin = { style: "thin", color: { rgb: BORDER } };
const box = { top: thin, bottom: thin, left: thin, right: thin };

type Cell = string | number | undefined;
type Styled = { v: string | number; t: "s" | "n"; s?: object };

const cell = (v: Cell, s?: object): Styled => (typeof v === "number" ? { v, t: "n", s } : { v: v ?? "", t: "s", s });

/** Sheet names: at most 31 characters, no []:*?/\ and not repeated. */
function sheetName(title: string, used: Set<string>) {
  const base = title.replace(/[[\]:*?/\\]/g, "").slice(0, 28).trim() || "Hoja";
  let name = base, i = 2;
  while (used.has(name)) name = `${base.slice(0, 26)} ${i++}`;
  used.add(name);
  return name;
}

/** Column widths from the longest value of each column (in characters). */
function widths(rows: Cell[][]): { wch: number }[] {
  const n = Math.max(...rows.map((r) => r.length));
  return Array.from({ length: n }, (_, c) => ({ wch: Math.min(48, Math.max(10, ...rows.map((r) => String(r[c] ?? "").length + 2))) }));
}

/**
 * The report as a real Excel file (.xlsx, base64): a "Resumen" sheet with the title, farm, period and figures,
 * then one sheet per table with a green header, light stripes, borders, filters and column widths that fit.
 */
export function reportXlsx(r: Report): string {
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  const code = docCode(r.kind, r.farm, r.period, todayDay());

  const title = { font: { bold: true, sz: 16, color: { rgb: GREEN } } };
  const muted = { font: { sz: 10, color: { rgb: GREY } } };
  const key = { font: { color: { rgb: GREY } }, border: box };
  const val = { font: { bold: true, color: { rgb: GREEN } }, fill: { fgColor: { rgb: TINT } }, border: box };
  const summary: Styled[][] = [
    [cell(`${r.title}`, title)],
    [cell(`${r.farm} · ${r.place}`, muted)],
    [cell(`Periodo: ${r.period}`, muted)],
    [cell(`Documento ${code} · generado con TrazAgro el ${shortDate(todayDay())}`, muted)],
    [],
    [cell("Indicador", { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: GREEN } }, border: box }), cell("Valor", { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: GREEN } }, border: box })],
    ...r.summary.map(([k, v]) => [cell(k, key), cell(v, val)]),
    [],
    [cell("Las demás hojas tienen el detalle de cada tabla.", muted)],
  ];
  const ws0 = XLSX.utils.aoa_to_sheet(summary);
  ws0["!cols"] = [{ wch: 38 }, { wch: 28 }];
  ws0["!merges"] = [0, 1, 2, 3].map((r0) => ({ s: { r: r0, c: 0 }, e: { r: r0, c: 1 } }));
  XLSX.utils.book_append_sheet(wb, ws0, sheetName("Resumen", used));

  const head = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: GREEN } }, alignment: { vertical: "center", wrapText: true }, border: box };
  for (const t of r.tables) {
    const rows: Styled[][] = [
      [cell(t.title, { font: { bold: true, sz: 13, color: { rgb: GREEN } } })],
      [],
      t.head.map((h) => cell(h, head)),
      ...(t.rows.length
        ? t.rows.map((row, i) => row.map((v) => cell(v, { border: box, fill: i % 2 ? { fgColor: { rgb: TINT } } : undefined, alignment: { vertical: "top" } })))
        : [[cell(t.empty ?? "Sin datos.", muted)]]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = widths([t.head, ...t.rows]);
    if (t.rows.length) ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 2, c: 0 }, e: { r: 2 + t.rows.length, c: t.head.length - 1 } }) };
    XLSX.utils.book_append_sheet(wb, ws, sheetName(t.title, used));
  }
  wb.Props = { Title: r.title, Author: "TrazAgro", Company: r.farm };
  return XLSX.write(wb, { type: "base64", bookType: "xlsx" }) as string;
}



/** Excel template to bring animals: green header with the columns the import expects and two examples. */
export function animalsTemplateXlsx(): string {
  const head = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: GREEN } }, border: box };
  const ex = { font: { italic: true, color: { rgb: GREY } }, border: box };
  const rows: Styled[][] = [
    ["arete", "rfid", "nombre", "sexo", "raza", "nacimiento"].map((h) => cell(h, head)),
    ["00201", "982000123456789", "Paloma", "hembra", "Gyr", "2022-03-15"].map((v) => cell(v, ex)),
    ["00202", "", "Tornado", "macho", "Brahman", "10/08/2023"].map((v) => cell(v, ex)),
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 12 }, { wch: 20 }, { wch: 16 }, { wch: 10 }, { wch: 14 }, { wch: 14 }];
  const notes = XLSX.utils.aoa_to_sheet([
    [cell("Cómo llenar la plantilla", { font: { bold: true, sz: 14, color: { rgb: GREEN } } })],
    [cell("• Una fila por animal. Borra las dos filas de ejemplo.")],
    [cell("• arete: el número visible (solo números). rfid: el número del chip del arete, si tiene.")],
    [cell("• sexo: hembra o macho. nacimiento: 2022-03-15 o 15/03/2022.")],
    [cell("• Guárdala y súbela en TrazAgro → Ajustes y datos → Traer animales desde Excel.")],
  ]);
  notes["!cols"] = [{ wch: 90 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Animales");
  XLSX.utils.book_append_sheet(wb, notes, "Instrucciones");
  return XLSX.write(wb, { type: "base64", bookType: "xlsx" }) as string;
}

/** First sheet of an Excel file (base64) as ";"-separated text, the format the animal import reads. */
export function xlsxToCsv(base64: string): string {
  const wb = XLSX.read(base64, { type: "base64", cellDates: false, raw: false });
  const first = wb.Sheets[wb.SheetNames[0]!];
  return first ? XLSX.utils.sheet_to_csv(first, { FS: ";", blankrows: false }) : "";
}
