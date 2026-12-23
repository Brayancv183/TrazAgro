import type { SQLiteDatabase } from "expo-sqlite";
import {
  addDays, appliedProduct, calvingDates, withdrawalPreview, MILK_USES, barChart, categoryOf, docCode, docHtml, hBarChart, daysBetween, herdMetrics, monthsOfRecords, inWithdrawal, money, num, REPRO_LABEL, reproStatus, shortDate, todayDay, weightSummary, withdrawalFor,
  type Animal, type AnimalEvent,
} from "@trazagro/shared";
import { listLots, listMilk, loadFarmBundle } from "../db/repo";
import { loadAuthors } from "./people";
import { csvRow } from "./share";

/**
 * Every report as plain data (summary + tables), so the same content comes out as an Excel sheet (CSV) and as a
 * branded PDF. Each report says whether it covers a period or is a picture of today.
 */
export type ReportKind = "hato" | "sanidad" | "finanzas" | "leche" | "metricas" | "pesajes" | "reproduccion" | "insumos";
export type Period = "1" | "3" | "6" | "12" | "todo";

export const PERIODS: { id: Period; label: string }[] = [
  { id: "1", label: "Último mes" }, { id: "3", label: "3 meses" }, { id: "6", label: "6 meses" }, { id: "12", label: "12 meses" },
];

export const REPORTS: Record<ReportKind, { name: string; sub: string; snapshot?: boolean; money?: boolean }> = {
  hato: { name: "Inventario del hato", sub: "Aretes, categorías, lotes y pesos", snapshot: true },
  sanidad: { name: "Reporte sanitario", sub: "Vacunas, tratamientos y retiros" },
  finanzas: { name: "Ingresos y gastos", sub: "Por categoría y movimiento", money: true },
  leche: { name: "Producción de leche", sub: "Litros por día y por vaca" },
  metricas: { name: "Métricas del hato", sub: "Natalidad, mortalidad, ganancia y rentabilidad", money: true },
  pesajes: { name: "Pesajes y crecimiento", sub: "Pesos y ganancia diaria" },
  reproduccion: { name: "Reproducción", sub: "Estado de cada hembra, partos y servicios" },
  insumos: { name: "Inventario de insumos", sub: "Existencias, mínimos y consumo", snapshot: true },
};

/** Pesos stay a number, so Excel can add them up; on paper they read "$1.250.000". */
export type Cell = string | number | { money: number } | undefined;
export const cellText = (c: Cell): string => (c === undefined ? "" : typeof c === "object" ? money(c.money) : typeof c === "number" ? num(c, 2) : c);
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
export interface ReportTable { title: string; head: string[]; rows: Cell[][]; empty?: string }
export interface Report { kind: ReportKind; title: string; farm: string; place: string; period: string; summary: [string, Cell][]; tables: ReportTable[]; fileBase: string; charts?: string[] }

const SESSION = { manana: "Mañana", tarde: "Tarde", dia: "Todo el día" } as const;
const TYPE: Record<string, string> = {
  vacuna: "Vacuna", tratamiento: "Tratamiento", desparasitacion: "Desparasitación", parto: "Parto", servicio: "Servicio", diagnostico: "Palpación", secado: "Secado", aborto: "Aborto",
};
const STATUS = { activo: "Activo", vendido: "Vendido", muerto: "Muerto", sacrificado: "Sacrificado", perdido: "Perdido", trasladado: "Trasladado" } as const;
const KIND = { vacuna: "Vacuna", medicina: "Medicina", insumo: "Insumo", herramienta: "Herramienta" } as const;
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export async function buildReport(db: SQLiteDatabase, farmId: string, kind: ReportKind, period: Period, opts: { onlyActive?: boolean } = {}): Promise<Report | undefined> {
  const today = todayDay();
  const b = await loadFarmBundle(db, farmId);
  if (!b.farm) return undefined;
  const months = period === "todo" ? 1200 : Number(period);
  const from = addDays(today, -Math.round(months * 30.4));
  const inP = (d: string) => d >= from && d <= today;
  const meta = REPORTS[kind];
  const periodLabel = meta.snapshot ? `Al ${shortDate(today)}` : period === "todo" ? "Todo el historial" : `${shortDate(from)} – ${shortDate(today)}`;
  const label = (id?: string) => { const a = b.animals.find((x) => x.id === id); return a ? `${a.name ?? ""}${a.tagVisual ? ` #${a.tagVisual}` : ""}`.trim() : "—"; };
  const evOf = new Map<string, AnimalEvent[]>();
  for (const e of b.events) evOf.set(e.animalId, [...(evOf.get(e.animalId) ?? []), e]);
  const active = b.animals.filter((a) => a.status === "activo");
  const lots = await listLots(db, farmId);
  const category = (a: Animal) => categoryOf(a.sex, a.birthDate, calvingDates(evOf.get(a.id) ?? []).length, today);
  const summary: [string, Cell][] = [];
  const authors = await loadAuthors(db, farmId);
  const tables: ReportTable[] = [];
  const charts: string[] = [];

  if (kind === "hato") {
    const list = b.animals.filter((a) => !opts.onlyActive || a.status === "activo").sort((x, y) => (x.tagVisual ?? "").localeCompare(y.tagVisual ?? ""));
    const byCat = new Map<string, number>();
    for (const a of active) byCat.set(category(a), (byCat.get(category(a)) ?? 0) + 1);
    summary.push(["Animales activos", String(active.length)], ["Hembras", String(active.filter((a) => a.sex === "hembra").length)], ["Machos", String(active.filter((a) => a.sex === "macho").length)]);
    tables.push({ title: "Por categoría", head: ["Categoría", "Animales"], rows: [...byCat].map(([c, n]) => [cap(c), n]) });
    charts.push(hBarChart("Composición del hato", [...byCat].sort((x, y) => y[1] - x[1]).map(([c, n]) => [cap(c), n, `${n}`])));
    tables.push({
      title: "Animales", head: ["Arete", "Chip del arete", "Nombre", "Sexo", "Raza", "Nacimiento", "Categoría", "Lote", "Último peso (kg)", "Estado"],
      rows: list.map((a) => { const w = weightSummary(evOf.get(a.id) ?? []); return [a.tagVisual, a.rfid, a.name, a.sex === "hembra" ? "Hembra" : "Macho", a.breed, a.birthDate, cap(category(a)), lots.find((l) => l.id === a.lotId)?.name, w.lastKg, STATUS[a.status]]; }),
    });
  } else if (kind === "sanidad") {
    const retiro = active.map((a) => ({ a, w: withdrawalFor(evOf.get(a.id) ?? [], b.products) })).filter((x) => { const on = inWithdrawal(x.w, today); return on.milk || on.meat; });
    const apps = b.events.filter((e) => ["vacuna", "tratamiento", "desparasitacion"].includes(e.type) && inP(e.date)).sort((x, y) => y.date.localeCompare(x.date));
    const yearAgo = addDays(today, -365);
    const vac = new Set(b.events.filter((e) => e.type === "vacuna" && e.date >= yearAgo).map((e) => e.animalId));
    summary.push(["Aplicaciones en el periodo", String(apps.length)], ["Animales en días de retiro", String(retiro.length)],
      ["Vacunados en el último año", `${active.filter((a) => vac.has(a.id)).length} de ${active.length}`]);
    tables.push({ title: "En días de retiro hoy", head: ["Animal", "Leche hasta", "Carne hasta"], empty: "Ningún animal en días de retiro.",
      rows: retiro.map(({ a, w }) => [label(a.id), w.milkUntil && w.milkUntil >= today ? shortDate(w.milkUntil) : "—", w.meatUntil && w.meatUntil >= today ? shortDate(w.meatUntil) : "—"]) });
    const byProduct = new Map<string, number>();
    for (const e of apps) { const n = appliedProduct(e, b.products)?.name ?? TYPE[e.type] ?? "Otro"; byProduct.set(n, (byProduct.get(n) ?? 0) + 1); }
    charts.push(hBarChart("Aplicaciones por producto", [...byProduct].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([n, c]) => [n, c, `${c}`])));
    tables.push({ title: "Aplicaciones", head: ["Fecha", "Tipo", "Animal", "Lote", "Producto", "Dosis", "Retiro hasta", "Responsable"], empty: "Sin aplicaciones en el periodo.",
      rows: apps.map((e) => {
        const p = appliedProduct(e, b.products);
        const w = p ? withdrawalPreview(e.date, p) : {};
        const lot = lots.find((l) => l.id === b.animals.find((a) => a.id === e.animalId)?.lotId)?.name;
        return [e.date, TYPE[e.type], label(e.animalId), lot, p?.name, e.dose, [w.milkUntil && `Leche ${shortDate(w.milkUntil)}`, w.meatUntil && `Carne ${shortDate(w.meatUntil)}`].filter(Boolean).join(" · ") || "Sin retiro", authors.name(e.createdBy)];
      }) });
  } else if (kind === "finanzas") {
    const list = b.movements.filter((m) => inP(m.date)).sort((x, y) => y.date.localeCompare(x.date));
    const inc = list.filter((m) => m.kind === "ingreso").reduce((n, m) => n + m.amount, 0);
    const exp = list.filter((m) => m.kind === "gasto").reduce((n, m) => n + m.amount, 0);
    summary.push(["Ingresos", { money: inc }], ["Gastos", { money: exp }], ["Utilidad", { money: inc - exp }]);
    const byCat = new Map<string, { kind: string; total: number }>();
    for (const m of list) { const k = `${m.kind}:${m.category}`; byCat.set(k, { kind: m.kind, total: (byCat.get(k)?.total ?? 0) + m.amount }); }
    tables.push({ title: "Por categoría", head: ["Tipo", "Categoría", "Total"], rows: [...byCat].sort((x, y) => y[1].total - x[1].total).map(([k, v]) => [v.kind === "ingreso" ? "Ingreso" : "Gasto", k.split(":")[1], { money: v.total }]) });
    charts.push(hBarChart("Ingresos y gastos", [["Ingresos", inc, money(inc)], ["Gastos", exp, money(exp)]]));
    charts.push(hBarChart("Gastos por categoría", [...byCat].filter(([, v]) => v.kind === "gasto").sort((x, y) => y[1].total - x[1].total).map(([k, v]) => [k.split(":")[1]!, v.total, money(v.total)])));
    tables.push({ title: "Movimientos", head: ["Fecha", "Tipo", "Categoría", "Descripción", "Valor", "Anotó"], empty: "Sin movimientos en el periodo.",
      rows: list.map((m) => [m.date, m.kind === "ingreso" ? "Ingreso" : "Gasto", m.category, m.description, { money: m.kind === "ingreso" ? m.amount : -m.amount }, authors.name(m.createdBy)]) });
  } else if (kind === "leche") {
    const milk = (await listMilk(db, farmId, from)).filter((m) => inP(m.date));
    const total = milk.reduce((n, m) => n + m.liters, 0);
    const days = new Map<string, number>();
    for (const m of milk) days.set(m.date, (days.get(m.date) ?? 0) + m.liters);
    const cows = new Map<string, { l: number; d: Set<string> }>();
    for (const m of milk) if (m.animalId) { const c = cows.get(m.animalId) ?? { l: 0, d: new Set() }; c.l += m.liters; c.d.add(m.date); cows.set(m.animalId, c); }
    summary.push(["Litros en el periodo", num(total)], ["Promedio por día ordeñado", days.size ? `${num(total / days.size)} L` : "—"], ["Vacas con registro", String(cows.size)]);
    charts.push(barChart("Litros por día", [...days].sort((x, y) => x[0].localeCompare(y[0])).slice(-31).map(([d, l]) => [d.slice(8), l])));
    charts.push(hBarChart("Mejores vacas (promedio L/día)", [...cows].map(([id, c]) => [label(id), c.l / c.d.size] as [string, number]).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([n, v]) => [n, v, `${num(v)} L`])));
    tables.push({ title: "Por vaca", head: ["Vaca", "Litros", "Días", "Promedio L/día"], rows: [...cows].sort((x, y) => y[1].l - x[1].l).map(([id, c]) => [label(id), round(c.l), c.d.size, round(c.l / c.d.size)]) });
    tables.push({ title: "Por día", head: ["Fecha", "Litros"], empty: "Sin ordeños en el periodo.", rows: [...days].sort((x, y) => y[0].localeCompare(x[0])).map(([d, l]) => [d, round(l)]) });
    tables.push({ title: "Registros", head: ["Fecha", "Ordeño", "Vaca", "Litros", "Para qué", "Anotó"],
      rows: milk.map((m) => [m.date, SESSION[m.session], m.animalId ? label(m.animalId) : "Tanque", round(m.liters), MILK_USES.find((u) => u.id === (m.use ?? "venta"))!.label, authors.name(m.createdBy)]) });
  } else if (kind === "metricas") {
    const milk = await listMilk(db, farmId, from);
    const m = herdMetrics(b.animals, b.events, b.movements, milk, today, months, period === "todo" ? monthsOfRecords(b.movements, today) : months);
    const opt = (v: number | undefined, unit = "") => (v === undefined ? "—" : `${num(v)}${unit}`);
    summary.push(["Animales activos", String(m.active)], ["Natalidad", opt(m.birthRate, " %")], ["Mortalidad", opt(m.mortality, " %")],
      ["Ganancia de peso", opt(m.avgDailyGain, " kg/día")], ["Intervalo entre partos", opt(m.calvingInterval, " días")], ["Leche producida", `${num(m.milkLiters)} L`]);
    tables.push({ title: "Rentabilidad", head: ["Indicador", "Valor"], rows: [
      ["Ingresos", { money: m.income }], ["Gastos", { money: m.expenses }], ["Utilidad del periodo", { money: m.income - m.expenses }],
      ["Utilidad por animal al mes", m.netPerAnimalMonth !== undefined ? { money: Math.round(m.netPerAnimalMonth) } : "—"],
      ["Costo por litro", m.milkLiters ? { money: Math.round(m.expenses / m.milkLiters) } : "—"],
    ] });
    tables.push({ title: "Composición del hato", head: ["Categoría", "Animales"], rows: Object.entries(m.byCategory).map(([c, n]) => [cap(c), n]) });
    charts.push(hBarChart("Ingresos y gastos del periodo", [["Ingresos", m.income, money(m.income)], ["Gastos", m.expenses, money(m.expenses)]]));
    charts.push(hBarChart("Composición del hato", Object.entries(m.byCategory).map(([c, n]) => [cap(c), n ?? 0, `${n}`])));
    tables.push({ title: "Movimiento del hato", head: ["Indicador", "Valor"], rows: [["Nacimientos", m.births], ["Muertes o pérdidas", m.deaths]] });
  } else if (kind === "pesajes") {
    const list = b.events.filter((e) => e.type === "pesaje" && e.weightKg && inP(e.date)).sort((x, y) => y.date.localeCompare(x.date));
    const rows = active.map((a) => ({ a, w: weightSummary(evOf.get(a.id) ?? []) })).filter((x) => x.w.lastKg);
    const gains = rows.map((x) => x.w.dailyGainKg).filter((g): g is number => g !== undefined);
    summary.push(["Pesajes en el periodo", String(list.length)], ["Animales con peso", `${rows.length} de ${active.length}`],
      ["Ganancia promedio", gains.length ? `${num(gains.reduce((a, c) => a + c, 0) / gains.length, 2)} kg/día` : "—"]);
    tables.push({ title: "Último peso por animal", head: ["Animal", "Último peso (kg)", "Fecha", "Ganancia kg/día"], empty: "Sin pesajes todavía.",
      rows: rows.sort((x, y) => (y.w.dailyGainKg ?? -9) - (x.w.dailyGainKg ?? -9)).map(({ a, w }) => [label(a.id), round(w.lastKg!), w.lastDate, w.dailyGainKg !== undefined ? round(w.dailyGainKg, 2) : "—"]) });
    charts.push(hBarChart("Mejor ganancia de peso (kg/día)", rows.filter((x) => x.w.dailyGainKg !== undefined).slice(0, 8).map(({ a, w }) => [label(a.id), Math.max(0, w.dailyGainKg!), num(w.dailyGainKg!, 2)])));
    tables.push({ title: "Pesajes del periodo", head: ["Fecha", "Animal", "Peso (kg)"], empty: "Sin pesajes en el periodo.", rows: list.map((e) => [e.date, label(e.animalId), round(e.weightKg!)]) });
  } else if (kind === "reproduccion") {
    const females = active.filter((a) => a.sex === "hembra" && category(a) !== "ternera");
    const st = females.map((a) => ({ a, r: reproStatus(evOf.get(a.id) ?? [], today) }));
    const count = (s: string) => st.filter((x) => x.r.state === s).length;
    const evs = b.events.filter((e) => ["parto", "servicio", "diagnostico", "secado", "aborto"].includes(e.type) && inP(e.date)).sort((x, y) => y.date.localeCompare(x.date));
    summary.push(["Hembras en edad reproductiva", String(females.length)], ["Preñadas", String(count("prenada"))], ["Servidas", String(count("servida"))],
      ["Vacías", String(count("vacia"))], ["Partos atrasados", String(st.filter((x) => x.r.lateDays).length)],
      ["Partos en el periodo", String(new Set(evs.filter((e) => e.type === "parto").map((e) => `${e.animalId}:${e.date}`)).size)], ["Abortos en el periodo", String(evs.filter((e) => e.type === "aborto").length)]);
    charts.push(hBarChart("Estado reproductivo", ([["Preñadas", count("prenada")], ["Servidas", count("servida")], ["Recién paridas", count("parida")], ["Vacías", count("vacia")]] as [string, number][]).map(([n, c]) => [n, c, `${c}`])));
    tables.push({ title: "Estado de cada hembra", head: ["Hembra", "Estado", "Último parto", "Último servicio", "Parto esperado", "Días de atraso", "Días abiertos"],
      rows: st.map(({ a, r }) => [label(a.id), REPRO_LABEL[r.state], r.lastCalving, r.lastService, r.expectedCalving, r.lateDays, r.openDays]) });
    tables.push({ title: "Partos, servicios y palpaciones", head: ["Fecha", "Tipo", "Hembra", "Detalle", "Anotó"], empty: "Sin registros en el periodo.",
      rows: evs.map((e) => [e.date, TYPE[e.type], label(e.animalId), e.type === "diagnostico" ? (e.notes === "preñada" ? "Preñada" : "Vacía") : (e.notes ?? "").replace(/^monta: /, "Monta con ").replace(/^ia: /, "Inseminación · "), authors.name(e.createdBy)]) });
  } else {
    const used = new Map<string, number>();
    for (const e of b.events) if (e.productId && e.quantity && inP(e.date)) used.set(e.productId, (used.get(e.productId) ?? 0) + e.quantity);
    const low = b.products.filter((p) => p.stock <= 0 || (p.minStock && p.stock <= p.minStock));
    const expiring = b.products.filter((p) => p.expiresOn && daysBetween(today, p.expiresOn) <= 30);
    summary.push(["Productos", String(b.products.length)], ["Agotados o bajo el mínimo", String(low.length)], ["Vencidos o por vencer (30 días)", String(expiring.length)]);
    tables.push({ title: "Existencias", head: ["Producto", "Tipo", "Hay", "Unidad", "Mínimo", "Vence", "Retiro leche", "Retiro carne"],
      rows: b.products.map((p) => [p.name, KIND[p.kind], round(p.stock, 2), p.unit, p.minStock !== undefined ? round(p.minStock, 2) : "", p.expiresOn, p.withdrawalMilkDays || "", p.withdrawalMeatDays || ""]) });
    charts.push(hBarChart("Más usados en el periodo", [...used].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([id, q]) => { const p = b.products.find((x) => x.id === id); return [p?.name ?? "—", q, `${num(q)} ${p?.unit ?? ""}`]; })));
    tables.push({ title: period === "todo" ? "Consumo en todo el historial" : `Consumo en los últimos ${months} ${months === 1 ? "mes" : "meses"}`, head: ["Producto", "Usado", "Unidad"], empty: "Sin consumo registrado.",
      rows: [...used].map(([id, q]) => { const p = b.products.find((x) => x.id === id); return [p?.name ?? "—", round(q, 2), p?.unit]; }) });
  }

  const slug = b.farm.name.replace(/\s+/g, "_");
  return {
    kind, title: meta.name, farm: b.farm.name, place: `${b.farm.municipality}, ${b.farm.department}${b.farm.icaRegistration ? ` · ${/^ICA/i.test(b.farm.icaRegistration) ? "" : "Reg. ICA "}${b.farm.icaRegistration}` : ""}`,
    period: periodLabel, summary, tables, charts: charts.filter(Boolean), fileBase: `${meta.name.replace(/\s+/g, "_")}_${slug}_${today}`,
  };
}

/**
 * "Todo en Excel" / "Copia completa": every report of the farm, with its whole history, in one file.
 * Money reports only for people who can see money.
 */
export async function buildFullReport(db: SQLiteDatabase, farmId: string, withMoney: boolean): Promise<Report | undefined> {
  const kinds = (Object.keys(REPORTS) as ReportKind[]).filter((k) => withMoney || !REPORTS[k].money);
  const parts = (await Promise.all(kinds.map((k) => buildReport(db, farmId, k, "todo", { onlyActive: false })))).filter((r): r is Report => !!r);
  if (!parts.length) return undefined;
  const first = parts[0]!;
  const today = todayDay();
  return {
    kind: "hato", title: "Copia completa de la finca", farm: first.farm, place: first.place, period: `Todo el historial al ${shortDate(today)}`,
    summary: first.summary,
    tables: parts.flatMap((r) => r.tables.map((t) => ({ ...t, title: `${r.title} · ${t.title}` }))),
    charts: parts.flatMap((r) => r.charts ?? []),
    fileBase: `Copia_completa_${first.farm.replace(/\s+/g, "_")}_${today}`,
  };
}

/** Excel (CSV with ";" as Excel in Spanish expects): the summary first, then every table under its title. */
export function reportCsv(r: Report): string {
  const lines = [csvRow([r.title]), csvRow([r.farm, r.place]), csvRow(["Periodo", r.period]), ""];
  for (const [k, v] of r.summary) lines.push(csvRow([k, cellText(v)]));
  for (const t of r.tables) {
    lines.push("", csvRow([t.title]), csvRow(t.head));
    for (const row of t.rows) lines.push(csvRow(row.map(cellText)));
  }
  return lines.join("\n");
}

const esc = (t: Cell) => cellText(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** PDF with the professional TrazAgro look (watermark, logo, document code, seal and app QR): summary, charts, tables. */
export function reportHtml(r: Report, brand: { logo?: string; qrApp?: string } = {}): string {
  const tiles = `<section><div class="tiles">${r.summary.map(([k, v]) => `<div class="tile"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}</div></section>`;
  const tables = r.tables.map((t) => `<section><h2>${esc(t.title)}</h2>${t.rows.length
    ? `<table><thead><tr>${t.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`
    : `<p class="muted">${esc(t.empty ?? "Sin datos.")}</p>`}</section>`).join("");
  return docHtml({
    title: r.title, subtitle: `${r.farm} · ${r.place} · ${r.period}`, logo: brand.logo, qrApp: brand.qrApp,
    code: docCode(r.kind, r.farm, r.period, todayDay()), issued: shortDate(todayDay()), seal: true,
    body: tiles + (r.charts ?? []).join("") + tables,
  });
}
