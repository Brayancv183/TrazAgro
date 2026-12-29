import XLSX from "xlsx-js-style";
import { docCode, shortDate, todayDay } from "@trazagro/shared";
import { cellText, type Cell, type Report } from "./reports";
import { excelWatermark } from "./brand";
import { brandXlsx } from "./xlsxBrand";

const GREEN = "1B5E20", TINT = "F1F7EC", BORDER = "C9D3C2", GREY = "5B635E";
const thin = { style: "thin", color: { rgb: BORDER } };
const box = { top: thin, bottom: thin, left: thin, right: thin };

type Styled = { v: string | number; t: "s" | "n"; s?: object; z?: string };

/** Pesos as Excel numbers: they add up, and show as $1.250.000 (Excel puts the separator of its own language). */
const PESOS = '"$"#,##0;[Red]-"$"#,##0';

const cell = (v: Cell, s?: object): Styled => (typeof v === "object" ? { v: Math.round(v.money), t: "n", s: { ...s, numFmt: PESOS }, z: PESOS } : typeof v === "number" ? { v, t: "n", s } : { v: v ?? "", t: "s", s });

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
  return Array.from({ length: n }, (_, c) => ({ wch: Math.min(48, Math.max(10, ...rows.map((r) => cellText(r[c]).length + 2))) }));
}

/** Brand line on top of every sheet. */
const BRAND = { font: { bold: true, sz: 18, color: { rgb: GREEN } } };
const brandRows = (sub: string): Styled[][] => [
  [cell("TRAZAGRO · Trazabilidad ganadera", BRAND)],
  [cell(sub, { font: { sz: 10, color: { rgb: GREY } } })],
  [cell("", { border: { bottom: { style: "medium", color: { rgb: "AED581" } } } })],
];

/**
 * The report as a real Excel file (.xlsx, base64): a "Resumen" sheet with the title, farm, period and figures,
 * then one sheet per table with a green header, light stripes, borders, filters and column widths that fit.
 * Every sheet carries the TrazAgro line on top, a faint logo behind the cells and a printed header and footer.
 */
export async function reportXlsx(r: Report): Promise<string> {
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  const code = docCode(r.kind, r.farm, r.period, todayDay());

  const title = { font: { bold: true, sz: 16, color: { rgb: GREEN } } };
  const muted = { font: { sz: 10, color: { rgb: GREY } } };
  const key = { font: { color: { rgb: GREY } }, border: box };
  const val = { font: { bold: true, color: { rgb: GREEN } }, fill: { fgColor: { rgb: TINT } }, border: box };
  const sub = `${r.title} · ${r.farm} · ${r.period} · Documento ${code}`;
  const summary: Styled[][] = [
    ...brandRows(`Documento ${code} · generado el ${shortDate(todayDay())}`),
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
  ws0["!merges"] = [0, 1, 2, 3, 4, 5, 6].map((r0) => ({ s: { r: r0, c: 0 }, e: { r: r0, c: 1 } }));
  XLSX.utils.book_append_sheet(wb, ws0, sheetName("Resumen", used));

  const head = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: GREEN } }, alignment: { vertical: "center", wrapText: true }, border: box };
  for (const t of r.tables) {
    const rows: Styled[][] = [
      ...brandRows(sub),
      [cell(t.title, { font: { bold: true, sz: 13, color: { rgb: GREEN } } })],
      [],
      t.head.map((h) => cell(h, head)),
      ...(t.rows.length
        ? t.rows.map((row, i) => row.map((v) => cell(v, { border: box, fill: i % 2 ? { fgColor: { rgb: TINT } } : undefined, alignment: { vertical: "top" } })))
        : [[cell(t.empty ?? "Sin datos.", muted)]]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = widths([t.head, ...t.rows]);
    const last = Math.max(0, t.head.length - 1);
    ws["!merges"] = [0, 1, 2].map((r0) => ({ s: { r: r0, c: 0 }, e: { r: r0, c: Math.max(last, 3) } }));
    if (t.rows.length) ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 5, c: 0 }, e: { r: 5 + t.rows.length, c: last } }) };
    XLSX.utils.book_append_sheet(wb, ws, sheetName(t.title, used));
  }
  wb.Props = { Title: r.title, Author: "TrazAgro", Company: r.farm };
  const raw = XLSX.write(wb, { type: "base64", bookType: "xlsx" }) as string;
  return brandXlsx(raw, { watermark: await excelWatermark(), header: `${r.title} · ${r.farm}`, footer: `Documento ${code} · ${r.period} · generado con TrazAgro` });
}



/**
 * Excel template to bring animals: green header with the columns the import expects and two examples. The header row
 * stays first (the import reads it), so the brand goes in the watermark, the printed header and the instructions.
 */
export async function animalsTemplateXlsx(): Promise<string> {
  const head = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: GREEN } }, border: box };
  const ex = { font: { italic: true, color: { rgb: GREY } }, border: box };
  const rows: Styled[][] = [
    ["arete", "rfid", "nombre", "sexo", "raza", "nacimiento", "origen", "partos"].map((h) => cell(h, head)),
    ["00201", "982000123456789", "Paloma", "hembra", "Gyr", "2020-03-15", "comprado", "2"].map((v) => cell(v, ex)),
    ["00202", "", "Tornado", "macho", "Brahman", "10/08/2023", "nacido", ""].map((v) => cell(v, ex)),
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 12 }, { wch: 20 }, { wch: 16 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 9 }];
  const notes = XLSX.utils.aoa_to_sheet([
    [cell("TRAZAGRO · Trazabilidad ganadera", BRAND)],
    [],
    [cell("Cómo llenar la plantilla", { font: { bold: true, sz: 14, color: { rgb: GREEN } } })],
    [cell("• Una fila por animal. Borra las dos filas de ejemplo.")],
    [cell("• arete: el número visible (solo números). rfid: el número del chip del arete, si tiene.")],
    [cell("• sexo: hembra o macho. nacimiento: 2022-03-15 o 15/03/2022.")],
    [cell("• origen: nacido (en tu finca) o comprado. Si lo dejas vacío queda como nacido.")],
    [cell("• partos: cuántas veces ha parido la hembra. Con 1 o más queda como vaca; vacío o 0 queda como novilla.")],
    [cell("• Guárdala y súbela en TrazAgro → Ajustes y datos → Traer animales desde Excel.")],
  ]);
  notes["!cols"] = [{ wch: 90 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Animales");
  XLSX.utils.book_append_sheet(wb, notes, "Instrucciones");
  const raw = XLSX.write(wb, { type: "base64", bookType: "xlsx" }) as string;
  return brandXlsx(raw, { watermark: await excelWatermark(), header: "Plantilla para traer animales", footer: "Plantilla de TrazAgro · llénala y súbela en Ajustes" });
}

/** First sheet of an Excel file (base64) as ";"-separated text, the format the animal import reads. */
export function xlsxToCsv(base64: string): string {
  const wb = XLSX.read(base64, { type: "base64", cellDates: false, raw: false });
  const first = wb.Sheets[wb.SheetNames[0]!];
  return first ? XLSX.utils.sheet_to_csv(first, { FS: ";", blankrows: false }) : "";
}
