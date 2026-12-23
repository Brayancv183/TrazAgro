/**
 * The look of every TrazAgro PDF (ficha del animal, reportes, copia completa): like an official certificate.
 * Watermark with the logo and "TRAZAGRO" on every page, the real logo in the header, a document code to verify it,
 * the seal "Trazabilidad verificada por TrazAgro" and, at the end, a QR to download the app.
 * Pure HTML/CSS so the phone (expo-print), the browser and the server render the same page.
 */
export interface DocShell {
  /** Big title ("Ficha del animal", "Reporte sanitario"). */
  title: string;
  /** Line under the title (farm, place, period). */
  subtitle?: string;
  /** Logo as a data URL (PNG). Without it the wordmark is written in text. */
  logo?: string;
  /** Inline <svg> of a QR that opens TrazAgro's download page. */
  qrApp?: string;
  /** Inline <svg> of a QR about this document (e.g. the animal). */
  qrDoc?: string;
  qrDocLabel?: string;
  /** Short code that identifies this document ("TA-7K2M-91QX"). */
  code: string;
  /** Issue date, already written ("2 dic 2026"). */
  issued: string;
  /** Show the round seal "Trazabilidad verificada". */
  seal?: boolean;
  /** Main content (HTML). */
  body: string;
  /**
   * «¿Quieres esto para tu finca?»: an invitation with the code of whoever made the document, at the end, so the
   * person who receives the ficha (a buyer, a neighbor) can get the app with a free month.
   */
  invite?: { code: string; url: string };
}

const esc = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Short, stable code for a document from its contents ("TA-XXXX-XXXX"). */
export function docCode(...parts: string[]): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (const ch of parts.join("|")) {
    h1 = Math.imul(h1 ^ ch.charCodeAt(0), 16777619) >>> 0;
    h2 = Math.imul(h2 + ch.charCodeAt(0), 2246822519) >>> 0;
  }
  const b = (n: number) => n.toString(36).toUpperCase().padStart(7, "0").slice(-4);
  return `TA-${b(h1)}-${b(h2)}`;
}

const SEAL = `<svg viewBox="0 0 120 120" width="96" height="96" aria-label="Trazabilidad verificada por TrazAgro">
  <defs><path id="sealArc" d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0"/></defs>
  <circle cx="60" cy="60" r="56" fill="#F1F7EC" stroke="#1B5E20" stroke-width="3"/>
  <circle cx="60" cy="60" r="34" fill="none" stroke="#7CB342" stroke-width="1.5" stroke-dasharray="2 4"/>
  <text font-family="Helvetica, Arial, sans-serif" font-size="10.5" font-weight="700" fill="#1B5E20" letter-spacing="1.6">
    <textPath href="#sealArc" startOffset="0">TRAZABILIDAD VERIFICADA · TRAZAGRO ·</textPath></text>
  <path d="M46 61l10 10 19-21" fill="none" stroke="#1B5E20" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export function docHtml(d: DocShell): string {
  const brand = d.logo
    ? `<img class="logo" src="${d.logo}" alt="TrazAgro">`
    : `<div class="word"><span class="t">Traz</span><span class="a">Agro</span></div>`;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(d.title)} · TrazAgro</title>
<style>
  @page { size: A4; margin: 12mm 13mm 14mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; color: #1F2A1F; font-size: 12.5px; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .wm { position: fixed; inset: 0; z-index: -1; display: flex; align-items: center; justify-content: center; pointer-events: none; }
  .wm img { width: 62%; opacity: .05; }
  .wm .wtext { position: absolute; font-size: 120px; font-weight: 800; letter-spacing: 14px; color: rgba(27,94,32,.045); transform: rotate(-32deg); white-space: nowrap; }
  .page { max-width: 780px; margin: 0 auto; padding: 4px 2px; position: relative; }
  header { display: flex; align-items: center; gap: 16px; padding-bottom: 12px; border-bottom: 3px double #1B5E20; }
  .logo { height: 58px; }
  .word { font-weight: 800; font-size: 26px; } .word .t { color: #1B5E20; } .word .a { color: #6D4C41; }
  .head { flex: 1; }
  .kicker { font-size: 10px; letter-spacing: 2.6px; color: #33691E; font-weight: 700; text-transform: uppercase; }
  h1 { margin: 2px 0 2px; font-size: 24px; line-height: 1.1; color: #1B5E20; }
  .sub { color: #5B635E; font-size: 12px; }
  .code { text-align: right; font-size: 10.5px; color: #5B635E; border: 1px solid #C9D3C2; border-radius: 8px; padding: 6px 9px; background: #FBFCF9; }
  .code b { display: block; font-size: 12.5px; color: #1B5E20; letter-spacing: 1px; }
  .qrdoc { text-align: center; font-size: 9.5px; color: #5B635E; }
  .qrdoc svg { width: 78px; height: 78px; display: block; margin: 0 auto 2px; }
  main { padding-top: 6px; }
  section { margin-top: 16px; break-inside: avoid-page; }
  h2 { font-size: 11px; letter-spacing: 2.2px; text-transform: uppercase; color: #fff; background: #1B5E20; display: inline-block; padding: 4px 10px; border-radius: 4px; margin: 0 0 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
  thead th { text-align: left; background: #E8F5E9; color: #1B5E20; padding: 6px 7px; border-bottom: 2px solid #7CB342; font-weight: 700; }
  tbody td { padding: 5px 7px; border-bottom: 1px solid #E6ECDF; vertical-align: top; }
  tbody tr:nth-child(even) td { background: rgba(241,247,236,.55); }
  tr { break-inside: avoid; }
  .kv th { text-align: left; font-weight: 400; color: #5B635E; width: 36%; padding: 5px 0; border-bottom: 1px solid #EEF2E8; }
  .kv td { font-weight: 700; padding: 5px 0; border-bottom: 1px solid #EEF2E8; }
  .tiles { display: flex; flex-wrap: wrap; gap: 8px; }
  .tile { flex: 1 1 140px; border: 1px solid #DCE5D3; border-left: 4px solid #7CB342; border-radius: 8px; padding: 8px 10px; background: #fff; }
  .tile small { display: block; color: #5B635E; font-size: 10.5px; } .tile b { font-size: 16px; color: #1B5E20; }
  .muted { color: #5B635E; } .ok { background: #E8F5E9; color: #1B5E20; padding: 8px 10px; border-radius: 8px; } .warn { background: #FFF4D6; color: #5C3F00; padding: 8px 10px; border-radius: 8px; }
  .chart { margin-top: 6px; }
  .bars { display: flex; align-items: flex-end; gap: 4px; height: 120px; border-bottom: 1px solid #C9D3C2; padding-bottom: 2px; }
  .bar { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; height: 100%; gap: 3px; min-width: 0; }
  .bar span { width: 100%; background: linear-gradient(#7CB342, #1B5E20); border-radius: 4px 4px 1px 1px; min-height: 3px; }
  .bar small { font-size: 9px; color: #5B635E; white-space: nowrap; }
  .labels { display: flex; gap: 4px; } .labels div { flex: 1; text-align: center; font-size: 8.5px; color: #5B635E; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-width: 0; }
  .hbars .row { display: flex; align-items: center; gap: 8px; margin: 3px 0; font-size: 11px; }
  .hbars .name { width: 34%; color: #1F2A1F; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .hbars .track { flex: 1; height: 10px; background: #EEF2E8; border-radius: 5px; overflow: hidden; } .hbars .fill { height: 100%; background: #7CB342; }
  .hbars .val { width: 22%; text-align: right; font-weight: 700; }
  .closing { display: flex; align-items: center; gap: 16px; margin-top: 22px; padding-top: 12px; border-top: 3px double #1B5E20; break-inside: avoid; }
  .closing .text { flex: 1; font-size: 10.5px; color: #5B635E; }
  .closing .text b { color: #1B5E20; }
  .qrapp { text-align: center; font-size: 9.5px; color: #1B5E20; font-weight: 700; }
  .qrapp svg { width: 84px; height: 84px; display: block; margin: 0 auto 2px; }
  .invite { margin-top: 12px; padding: 10px 14px; border-radius: 10px; background: #1B5E20; color: #fff; font-size: 11.5px; break-inside: avoid; }
  .invite b { color: #C5E1A5; } .invite .url { color: #E8F5E9; font-size: 10.5px; word-break: break-all; }
  .papeles { display: inline-flex; align-items: center; gap: 5px; margin-top: 6px; padding: 3px 10px 3px 6px; border-radius: 999px; border: 1.5px solid #1B5E20; color: #1B5E20; font-size: 10.5px; font-weight: 800; letter-spacing: .3px; background: #F1F7EC; }
  .papeles i { width: 14px; height: 14px; border-radius: 7px; background: #1B5E20; color: #fff; font-style: normal; font-size: 10px; line-height: 14px; text-align: center; }
</style></head><body>
<div class="wm">${d.logo ? `<img src="${d.logo}" alt="">` : ""}<div class="wtext">TRAZAGRO</div></div>
<div class="page">
<header>
  ${brand}
  <div class="head"><div class="kicker">TrazAgro · Trazabilidad ganadera</div><h1>${esc(d.title)}</h1>${d.subtitle ? `<div class="sub">${esc(d.subtitle)}</div>` : ""}</div>
  ${d.qrDoc ? `<div class="qrdoc">${d.qrDoc}${esc(d.qrDocLabel ?? "")}</div>` : ""}
  <div class="code">Documento N.º<b>${esc(d.code)}</b>Emitido el ${esc(d.issued)}</div>
</header>
<main>${d.body}</main>
<div class="closing">
  ${d.seal ? SEAL : ""}
  <div class="text"><b>Documento generado con TrazAgro</b> a partir de los registros de la finca. Código de verificación <b>${esc(d.code)}</b>, emitido el ${esc(d.issued)}. La información es la que el productor ha registrado en la app.</div>
  ${d.qrApp ? `<div class="qrapp">${d.qrApp}Descarga TrazAgro</div>` : ""}
</div>
${d.invite ? `<div class="invite"><b>¿Quieres esto para tu finca?</b> Lleva la historia de tus animales en el celular con TrazAgro, gratis y sin señal. Al crear tu cuenta usa el código <b>${esc(d.invite.code)}</b> y gana un mes gratis.<div class="url">${esc(d.invite.url)}</div></div>` : ""}
</div></body></html>`;
}

/** Vertical bars (e.g. liters per day). Values in order; labels under each bar. */
export function barChart(title: string, data: [string, number][], unit = ""): string {
  if (data.length < 2) return "";
  const max = Math.max(1, ...data.map(([, v]) => v));
  return `<section class="chart"><h2>${esc(title)}</h2><div class="bars">${data.map(([, v]) => `<div class="bar"><small>${esc(Math.round(v))}${esc(unit)}</small><span style="height:${Math.max(2, Math.round((v / max) * 100))}%"></span></div>`).join("")}</div>
<div class="labels">${data.map(([l]) => `<div>${esc(l)}</div>`).join("")}</div></section>`;
}

/** Horizontal bars (e.g. spending by category, best cows). */
export function hBarChart(title: string, data: [string, number, string][]): string {
  if (!data.length) return "";
  const max = Math.max(1, ...data.map(([, v]) => v));
  return `<section class="chart hbars"><h2>${esc(title)}</h2>${data.map(([n, v, shown]) => `<div class="row"><div class="name">${esc(n)}</div><div class="track"><div class="fill" style="width:${Math.max(2, Math.round((v / max) * 100))}%"></div></div><div class="val">${esc(shown)}</div></div>`).join("")}</section>`;
}
