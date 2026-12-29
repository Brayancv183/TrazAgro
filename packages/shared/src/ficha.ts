import { symptomLabel, type Animal, type AnimalEvent, type EventType, type Product } from "./domain";
import { calvingCount, REPRO_LABEL, reproStatus } from "./herd";
import { docCode, docHtml, barChart } from "./document";
import { ageText, appliedProduct, categoryOf, inWithdrawal, num, shortDate, weightSummary, withdrawalFor } from "./rules";

/**
 * The animal's ficha as one printable HTML page. The app turns it into a PDF ("Descargar PDF") and the server
 * serves the same page behind a shared link, so both always show the same information and look.
 */
export interface FichaPaper {
  label: string;
  /** Its pages as pictures (data URLs): each goes on its own page after the ficha. Without them it is only named. */
  images?: string[];
}

export interface FichaInput {
  animal: Animal;
  events: AnimalEvent[];
  products: Product[];
  today: string;
  farmName?: string;
  lotName?: string;
  motherLabel?: string;
  /** The father when he is one of the farm's animals; otherwise `sireNote` is shown. */
  fatherLabel?: string;
  /** Average liters per day over the last 7 days, for cows in milk. */
  milkAvg?: number;
  /** Photo as a data URL or file URI (optional). */
  photo?: string;
  /** QR code as an inline <svg> string (optional). */
  qrSvg?: string;
  /** Sections to include; all by default. */
  parts?: { id?: boolean; salud?: boolean; peso?: boolean; repro?: boolean };
  /** Footer note, e.g. "Enlace válido hasta el 20 dic". */
  note?: string;
  /** Logo (data URL) and the QR to download the app, for the professional PDF. */
  logo?: string;
  qrApp?: string;
  /** Code and link of whoever shares the ficha, for «¿Quieres esto para tu finca?». */
  invite?: { code: string; url: string };
  /** Documents of this animal (certificado de pureza…): named under its name and, when they come with pictures, attached. */
  papers?: FichaPaper[];
}

const LABEL: Record<EventType, string> = {
  vacuna: "Vacuna", tratamiento: "Tratamiento", desparasitacion: "Desparasitación", pesaje: "Pesaje", parto: "Parto", servicio: "Servicio",
  diagnostico: "Palpación", secado: "Secado", aborto: "Aborto", traslado: "Cambio de lote", baja: "Baja", nota: "Nota", reporte_ica: "Reportado al ICA",
};
const SALUD: EventType[] = ["vacuna", "tratamiento", "desparasitacion"];
const REPRO: EventType[] = ["parto", "servicio", "diagnostico", "secado", "aborto"];

const esc = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const row = (k: string, v?: string) => (v ? `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>` : "");

function detail(e: AnimalEvent, products: Product[]): string {
  const p = appliedProduct(e, products);
  if (e.type === "pesaje") return e.weightKg ? `${num(e.weightKg)} kg` : "";
  if (e.type === "diagnostico") return e.notes === "preñada" ? "Preñada" : "Vacía";
  if (e.type === "traslado") return `Pasó a ${e.notes ?? "otro lote"}`;
  if (e.type === "servicio") return (e.notes ?? "").replace(/^monta: /, "Monta con ").replace(/^ia: /, "Inseminación · ");
  return [e.type === "tratamiento" ? symptomLabel(e.symptom) : undefined, p?.name, e.dose].filter(Boolean).join(" · ") || e.notes || "";
}

/** The ficha's content (without the document shell), so one PDF can hold several animals. */
function fichaBody(f: FichaInput): { name: string; body: string } {
  const { animal: a, events, products, today } = f;
  const parts = { id: true, salud: true, peso: true, repro: true, ...f.parts };
  const female = a.sex === "hembra";
  const births = calvingCount(a, events);
  const category = categoryOf(a.sex, a.birthDate, births, today);
  const w = withdrawalFor(events, products);
  const on = inWithdrawal(w, today);
  const weight = weightSummary(events);
  const repro = female && category !== "ternera" ? reproStatus(events, today) : undefined;
  const name = a.name ?? (a.tagVisual ? `#${a.tagVisual}` : "Animal");
  const sorted = [...events].sort((x, y) => (x.date === y.date ? y.createdAt.localeCompare(x.createdAt) : y.date.localeCompare(x.date)));
  const pick = (types: EventType[]) => sorted.filter((e) => types.includes(e.type));
  const table = (list: AnimalEvent[], empty: string) => list.length
    ? `<table class="list">${list.map((e) => `<tr><td class="d">${esc(shortDate(e.date))}</td><td><b>${esc(LABEL[e.type])}</b>${detail(e, products) ? ` · ${esc(detail(e, products))}` : ""}</td></tr>`).join("")}</table>`
    : `<p class="muted">${esc(empty)}</p>`;
  const weights = pick(["pesaje"]).filter((e) => e.weightKg).slice(0, 12).reverse();

  const sections: string[] = [];
  if (parts.id) {
    sections.push(`<section><h2>Datos</h2><table class="kv">
      ${row("Categoría", cap(category))}${row("Raza", a.breed)}${row("Sexo", female ? "Hembra" : "Macho")}
      ${row("Edad", `${ageText(a.birthDate, today)} · nació el ${shortDate(a.birthDate)}`)}${row("Lote", f.lotName)}
      ${row("Origen", a.origin === "nacido" ? "Nació en la finca" : "Comprado")}${row("Madre", f.motherLabel)}${row("Padre o pajilla", f.fatherLabel ?? a.sireNote)}
      ${row("Etiquetas", a.tags?.join(", "))}${row("Leche", f.milkAvg !== undefined ? `${num(f.milkAvg)} L/día (promedio 7 días)` : undefined)}
    </table></section>`);
  }
  if (parts.salud) {
    const status = on.meat || on.milk
      ? `<p class="warn"><b>En días de retiro.</b> ${[on.milk && `Leche: no vender hasta el ${shortDate(w.milkUntil!)}.`, on.meat && `Carne: no sacrificar hasta el ${shortDate(w.meatUntil!)}.`].filter(Boolean).join(" ")}</p>`
      : `<p class="ok">Sin días de retiro activos: leche y carne se pueden vender.</p>`;
    sections.push(`<section><h2>Salud</h2>${status}${table(pick(SALUD), "Sin vacunas ni tratamientos registrados.")}</section>`);
  }
  if (parts.peso) {
    const bars = barChart("Evolución del peso (kg)", weights.map((e) => [shortDate(e.date), e.weightKg!]));
    const gain = weight.dailyGainKg !== undefined ? ` · ${weight.dailyGainKg >= 0 ? "gana" : "pierde"} ${num(Math.abs(weight.dailyGainKg), 2)} kg/día` : "";
    sections.push(`<section><h2>Peso</h2><p>${weight.lastKg ? `<b>${esc(num(weight.lastKg))} kg</b> el ${esc(shortDate(weight.lastDate!))}${esc(gain)}` : "Sin pesajes registrados."}</p>${bars}</section>`);
  }
  if (parts.repro && female) {
    const info = repro ? `<table class="kv">${row("Estado", REPRO_LABEL[repro.state])}${row("Partos", String(births))}
      ${row("Último parto", repro.lastCalving && shortDate(repro.lastCalving))}${row("Último servicio", repro.lastService && shortDate(repro.lastService))}
      ${row("Parto esperado", repro.expectedCalving && shortDate(repro.expectedCalving))}</table>` : "";
    sections.push(`<section><h2>Reproducción</h2>${info}${table(pick(REPRO), "Sin partos ni servicios registrados.")}</section>`);
  }
  sections.push(`<section><h2>Historial completo</h2>${table(sorted.slice(0, 60), "Sin registros todavía.")}</section>`);

  const head = `<section><div class="ident">
    ${f.photo ? `<img class="photo" src="${esc(f.photo)}" alt="">` : `<div class="tagbox">${esc(a.tagVisual ? a.tagVisual.slice(-3) : "—")}</div>`}
    <div class="idtext"><div class="name">${esc(name)}</div>
      <div class="muted">${esc([a.tagVisual && `Arete ${a.tagVisual}`, a.rfid && `Chip ${a.rfid}`, cap(category), a.breed, f.farmName].filter(Boolean).join(" · "))}</div>
      ${a.tags?.length ? `<div class="chips">${a.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : ""}
      <div class="papeles"><i>✓</i>Animal con papeles TrazAgro</div>
      ${f.papers?.length ? `<div class="papers">${f.papers.map((d) => `<span>${esc(d.label)}</span>`).join("")}</div>` : ""}
    </div></div></section>`;
  const attached = (f.papers ?? []).flatMap((d) => (d.images ?? []).map((src, i, all) =>
    `<div class="paper"><h2>${esc(d.label)}${all.length > 1 ? ` · hoja ${i + 1} de ${all.length}` : ""}</h2><div class="muted">${esc([name, a.name && a.tagVisual && `Arete ${a.tagVisual}`].filter(Boolean).join(" · "))}</div><img src="${esc(src)}" alt="${esc(d.label)}"></div>`)).join("");
  return {
    name,
    body: `<style>
      .ident { display: flex; gap: 14px; align-items: center; }
      .ident .photo { width: 130px; height: 98px; object-fit: cover; border-radius: 10px; border: 3px solid #AED581; }
      .ident .tagbox { width: 86px; height: 86px; border-radius: 12px; background: #1B5E20; color: #AED581; font-size: 30px; font-weight: 800; display: flex; align-items: center; justify-content: center; }
      .ident .name { font-size: 22px; font-weight: 800; color: #1B5E20; }
      .chips span { display: inline-block; margin: 4px 4px 0 0; padding: 2px 8px; border-radius: 10px; background: #DCEDC8; color: #1B5E20; font-size: 10.5px; font-weight: 700; }
      .papers span { display: inline-block; margin: 6px 6px 0 0; padding: 3px 9px; border-radius: 6px; border: 1px solid #AED581; color: #1B5E20; font-size: 10.5px; font-weight: 700; }
      .paper { page-break-before: always; break-before: page; break-inside: avoid; text-align: center; }
      .paper img { display: block; margin: 8px auto 0; max-width: 100%; max-height: 225mm; object-fit: contain; }
      .list .d { width: 92px; color: #5B635E; white-space: nowrap; }
    </style>${head}${sections.join("")}${f.note ? `<p class="muted" style="margin-top:12px">${esc(f.note)}</p>` : ""}${attached}`,
  };
}

export function fichaHtml(f: FichaInput): string {
  const { animal: a, today } = f;
  const { name, body } = fichaBody(f);
  return docHtml({
    title: "Ficha del animal", subtitle: [name, f.farmName, f.lotName].filter(Boolean).join(" · "),
    logo: f.logo, qrApp: f.qrApp, qrDoc: f.qrSvg, qrDocLabel: "Código del animal",
    code: docCode(a.id, a.updatedAt, today), issued: shortDate(today), seal: true, body, invite: f.invite,
  });
}

/**
 * Several animals in one PDF (a lot for sale, the animals to show a buyer or the vet): first a summary table with one
 * row per animal, then each animal's ficha on its own page.
 */
export function fichasHtml(list: FichaInput[], o: { today: string; farmName?: string; title?: string; logo?: string; qrApp?: string; invite?: { code: string; url: string } }): string {
  // A small photo column only when at least one animal has a profile photo.
  const withPhotos = list.some((f) => f.photo);
  const rows = list.map((f) => {
    const a = f.animal;
    const births = calvingCount(a, f.events);
    const w = weightSummary(f.events);
    const on = inWithdrawal(withdrawalFor(f.events, f.products), o.today);
    const thumb = withPhotos ? `<td class="th">${f.photo ? `<img src="${esc(f.photo)}" alt="">` : ""}</td>` : "";
    return `<tr>${thumb}<td><b>${esc(a.tagVisual ?? "—")}</b></td><td>${esc(a.name ?? "")}</td><td>${a.sex === "hembra" ? "H" : "M"}</td>
      <td>${esc(cap(categoryOf(a.sex, a.birthDate, births, o.today)))}</td><td>${esc(a.breed ?? "")}</td><td>${esc(ageText(a.birthDate, o.today))}</td>
      <td>${w.lastKg ? `${esc(num(w.lastKg))} kg` : "—"}</td><td>${on.meat || on.milk ? "<b>En retiro</b>" : "Libre"}</td></tr>`;
  }).join("");
  const females = list.filter((f) => f.animal.sex === "hembra").length;
  const kg = list.map((f) => weightSummary(f.events).lastKg ?? 0).reduce((n, x) => n + x, 0);
  const summary = `<style>
      .sum { width: 100%; border-collapse: collapse; font-size: 11px; }
      .sum th { text-align: left; background: #DCEDC8; color: #1B5E20; padding: 5px 6px; }
      .sum td { padding: 5px 6px; border-bottom: 1px solid #E6E1D6; }
      .sum .th { width: 34px; padding: 3px 4px; }
      .sum .th img { width: 30px; height: 30px; object-fit: cover; border-radius: 6px; display: block; }
      .totals { display: flex; gap: 10px; margin: 0 0 12px; }
      .totals div { flex: 1; background: #F1F7EC; border-radius: 10px; padding: 8px 10px; font-size: 11px; color: #5B635E; }
      .totals b { display: block; font-size: 18px; color: #1B5E20; }
      .animal { page-break-before: always; break-before: page; }
    </style>
    <section><div class="totals"><div><b>${list.length}</b>animales</div><div><b>${females}</b>hembras</div><div><b>${list.length - females}</b>machos</div>${kg ? `<div><b>${esc(num(kg))} kg</b>último peso sumado</div>` : ""}</div>
    <table class="sum"><tr>${withPhotos ? "<th></th>" : ""}<th>Arete</th><th>Nombre</th><th>Sexo</th><th>Categoría</th><th>Raza</th><th>Edad</th><th>Peso</th><th>Retiro</th></tr>${rows}</table></section>`;
  const fichas = list.map((f) => `<div class="animal">${fichaBody(f).body}</div>`).join("");
  return docHtml({
    title: o.title ?? `Fichas de ${list.length} animales`, subtitle: o.farmName, logo: o.logo, qrApp: o.qrApp,
    code: docCode(...list.map((f) => `${f.animal.id}${f.animal.updatedAt}`), o.today), issued: shortDate(o.today), seal: true,
    body: summary + fichas, invite: o.invite,
  });
}
