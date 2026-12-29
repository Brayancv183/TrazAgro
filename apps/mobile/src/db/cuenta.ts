import type { SQLiteDatabase } from "expo-sqlite";
import { canHaveCalved, todayDay, type AnimalOrigin, type AnimalSex } from "@trazagro/shared";
import { createAnimal, DuplicateTagError } from "./repo";

/**
 * Columns of the animal import, in the order they have without a header row. The last two are optional:
 * "origen" (nacido | comprado; default nacido) and "partos" (times she calved before; default none).
 */
export const IMPORT_COLUMNS = ["arete", "rfid", "nombre", "sexo", "raza", "nacimiento", "origen", "partos"] as const;
type Column = (typeof IMPORT_COLUMNS)[number] | "categoria";

/** How a header cell is recognized, whatever the order of the columns. */
const HEADER: [Column, RegExp][] = [
  ["rfid", /rfid|chip/i], ["arete", /^(arete|n[uú]mero|tag)/i], ["nombre", /nombre/i], ["sexo", /sexo/i], ["raza", /raza/i],
  ["nacimiento", /naci/i], ["origen", /origen/i], ["partos", /parto/i], ["categoria", /categor/i],
];

/** Column → position from the header row; the usual order when the header lacks a needed column. */
function readHeader(cells: string[]): Partial<Record<Column, number>> | undefined {
  const at: Partial<Record<Column, number>> = {};
  cells.forEach((c, i) => {
    const col = HEADER.find(([, re]) => re.test(c))?.[0];
    if (col && at[col] === undefined) at[col] = i;
  });
  return at.sexo !== undefined && at.nacimiento !== undefined ? at : undefined;
}

export interface ImportRow {
  line: number;
  tagVisual?: string;
  rfid?: string;
  name?: string;
  sex: AnimalSex;
  breed?: string;
  birthDate: string;
  origin: AnimalOrigin;
  priorCalvings?: number;
}
export interface ImportProblem { line: number; text: string }

/** Splits one CSV line on `sep`, honoring "quoted; fields" and doubled quotes. */
function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const pad = (n: string) => n.padStart(2, "0");

/** Accepts 2022-03-15, 15/03/2022, 15-03-2022 and 15/3/22. Returns YYYY-MM-DD or undefined. */
export function parseBirth(raw: string): string | undefined {
  const v = raw.trim();
  let y: string | undefined, m: string | undefined, d: string | undefined;
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(v);
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(v);
  if (iso) [, y, m, d] = iso;
  else if (dmy) { [, d, m, y] = dmy; if (y!.length === 2) y = `20${y}`; }
  else return undefined;
  const day = `${y}-${pad(m!)}-${pad(d!)}`;
  const dt = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== day) return undefined;
  if (day > todayDay() || Number(y) < 1990) return undefined;
  return day;
}

function parseSex(raw: string): AnimalSex | undefined {
  const v = raw.trim().toLowerCase();
  if (["hembra", "h", "f", "vaca", "novilla", "ternera"].includes(v)) return "hembra";
  if (["macho", "m", "toro", "novillo", "ternero"].includes(v)) return "macho";
  return undefined;
}

/** "2", "si" (at least one), "no" or empty. Undefined when it can't be understood. */
function parseCalvings(raw: string): number | undefined {
  const v = raw.trim().toLowerCase();
  if (!v || /^(no|ninguno|ninguna)$/.test(v)) return 0;
  if (/^s[ií]$/.test(v)) return 1;
  return /^\d{1,2}$/.test(v) && Number(v) <= 30 ? Number(v) : undefined;
}

/**
 * Reads pasted or picked CSV text (columns arete;rfid;nombre;sexo;raza;nacimiento[;origen;partos]; separator ; , or tab).
 * With a first row of column names they can come in any order. "vaca" as sex or category means she already calved. Rows with problems are returned apart, with their line number.
 */
export function parseAnimalsCsv(text: string): { rows: ImportRow[]; problems: ImportProblem[] } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const first = lines.find((l) => l.trim()) ?? "";
  const sep = first.includes(";") ? ";" : first.includes("\t") ? "\t" : ",";
  const rows: ImportRow[] = [];
  const problems: ImportProblem[] = [];
  const seen = new Set<string>();
  let at: Partial<Record<Column, number>> = Object.fromEntries(IMPORT_COLUMNS.map((c, i) => [c, i]));
  lines.forEach((raw, i) => {
    const line = i + 1;
    if (!raw.trim()) return;
    const c = splitLine(raw, sep);
    if (/^(arete|n[uú]mero|tag)/i.test(c[0] ?? "") && /sexo/i.test(raw)) { at = readHeader(c) ?? at; return; }
    const get = (col: Column) => c[at[col] ?? -1] ?? "";
    const tag = get("arete"), rfid = get("rfid"), name = get("nombre"), sexRaw = get("sexo"), breed = get("raza"), birthRaw = get("nacimiento"), originRaw = get("origen"), calvingsRaw = get("partos");
    const tagVisual = tag.replace(/\s+/g, "") || undefined;
    const chip = rfid.replace(/\s+/g, "") || undefined;
    if (!tagVisual && !chip && !name) return problems.push({ line, text: "Falta el arete, el chip o el nombre." });
    const sex = parseSex(sexRaw);
    if (!sex) return problems.push({ line, text: `Sexo “${sexRaw || "vacío"}”: escribe hembra o macho.` });
    const birthDate = parseBirth(birthRaw);
    if (!birthDate) return problems.push({ line, text: `Fecha de nacimiento “${birthRaw || "vacía"}”: usa 2022-03-15 o 15/03/2022.` });
    const written = parseCalvings(calvingsRaw);
    if (written === undefined) return problems.push({ line, text: `Partos “${calvingsRaw}”: escribe cuántas veces ha parido (0, 1, 2…).` });
    const able = canHaveCalved(sex, birthDate, todayDay());
    if (written > 0 && !able) return problems.push({ line, text: sex === "macho" ? "Tiene partos pero es macho: revisa el sexo." : "Tiene partos pero es muy joven: revisa la fecha de nacimiento." });
    const calledCow = [sexRaw, get("categoria")].some((x) => x.trim().toLowerCase() === "vaca");
    const priorCalvings = written || (able && calledCow && !calvingsRaw.trim() ? 1 : 0) || undefined;
    for (const code of [tagVisual, chip]) {
      if (!code) continue;
      if (seen.has(code)) return problems.push({ line, text: `El arete ${code} está repetido en el archivo.` });
      seen.add(code);
    }
    const o = originRaw.trim().toLowerCase();
    const origin: AnimalOrigin = o.startsWith("compr") ? "comprado" : "nacido";
    rows.push({ line, tagVisual, rfid: chip, name: name || undefined, sex, breed: breed || undefined, birthDate, origin, priorCalvings });
  });
  return { rows, problems };
}

/** Saves the parsed rows into the farm with createAnimal (one by one, so a duplicate tag only skips its row). */
export async function importAnimals(db: SQLiteDatabase, farmId: string, rows: ImportRow[]): Promise<{ created: number; problems: ImportProblem[] }> {
  let created = 0;
  const problems: ImportProblem[] = [];
  for (const r of rows) {
    try {
      await createAnimal(db, { farmId, tagVisual: r.tagVisual, rfid: r.rfid, name: r.name, sex: r.sex, breed: r.breed, birthDate: r.birthDate, origin: r.origin, priorCalvings: r.priorCalvings });
      created++;
    } catch (e) {
      problems.push({ line: r.line, text: e instanceof DuplicateTagError ? e.message : "No se pudo guardar." });
    }
  }
  return { created, problems };
}
