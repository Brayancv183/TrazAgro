// Material de feria de TrazAgro: QR de WhatsApp, vistas previas de las opciones y archivos de imprenta.
//
// Uso, desde la raíz del proyecto:
//   node docs/feria/generar.mjs                      → QR + vistas previas de todas las opciones (carpeta opciones/)
//   node docs/feria/generar.mjs pendon=2 folleto=1   → además, archivos de imprenta de las opciones elegidas
//
// Si cambia el número, cámbialo aquí (57 + celular, sin espacios ni +) y vuelve a correr el comando.
const WHATSAPP = "573248276377";
const MENSAJE = "Hola, vi TrazAgro en la feria y quiero inscribir mi finca en el piloto gratis.";

import { createRequire } from "node:module";
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "..", "..");
const require = createRequire(join(raiz, "package.json"));
const QRCode = require(join(raiz, "node_modules/.pnpm/qrcode@1.5.4/node_modules/qrcode"));
const { chromium } = require(join(raiz, "node_modules/.pnpm/playwright@1.64.1/node_modules/playwright"));

const elegido = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=")));
const solo = elegido.solo; // p. ej. solo=pendon-opcion-1 para revisar una sola opción

// 1. QR que abre WhatsApp con el mensaje ya escrito
const enlace = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(MENSAJE)}`;
const svg = await QRCode.toString(enlace, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#1B5E20", light: "#FFFFFF" } });
writeFileSync(join(aqui, "img", "qr.svg"), svg);

// 2. Número visible en todos los diseños: 573248276377 -> 324 827 6377
const local = WHATSAPP.replace(/^57/, "");
const bonito = local.length === 10 ? `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}` : local;
const htmls = readdirSync(aqui).filter((f) => f.endsWith(".html"));
for (const f of htmls) {
  const p = join(aqui, f);
  const antes = readFileSync(p, "utf8");
  const despues = antes.replace(/<span class="num-wa">[^<]*<\/span>/g, `<span class="num-wa">${bonito}</span>`);
  if (despues !== antes) writeFileSync(p, despues);
}

const browser = await chromium.launch();
const abrir = async (archivo, viewport, escala) => {
  const page = await browser.newPage({ viewport, deviceScaleFactor: escala });
  await page.goto(pathToFileURL(join(aqui, archivo)).href);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return page;
};
const PENDON = { width: 800, height: 2000 };
const FOLLETO = { width: 1100, height: 1700 };

// 3. Vistas previas de las opciones
mkdirSync(join(aqui, "opciones"), { recursive: true });
for (const f of htmls.filter((f) => /^(pendon|folleto)-opcion-\d\.html$/.test(f))) {
  const base = f.replace(".html", "");
  if (solo && solo !== base) continue;
  if (f.startsWith("pendon")) {
    const page = await abrir(f, PENDON, 1);
    await page.screenshot({ path: join(aqui, "opciones", `${base}.png`) });
    await page.close();
  } else {
    const page = await abrir(f, FOLLETO, 1.5);
    const lados = page.locator(".hoja");
    await lados.nth(0).screenshot({ path: join(aqui, "opciones", `${base}-exterior.png`) });
    await lados.nth(1).screenshot({ path: join(aqui, "opciones", `${base}-interior.png`) });
    await page.close();
  }
}

// 4. Archivos de imprenta de las opciones elegidas
const listos = [];
const dir = join(aqui, "imprenta");
if (elegido.pendon) {
  const f = `pendon-opcion-${elegido.pendon}.html`;
  mkdirSync(dir, { recursive: true });
  const pdf = await abrir(f, PENDON, 1);
  await pdf.pdf({ path: join(dir, "pendon-80x200cm.pdf"), width: "800mm", height: "2000mm", printBackground: true, pageRanges: "1" });
  await pdf.screenshot({ path: join(dir, "pendon-vista-previa.png") });
  const alta = await abrir(f, PENDON, 6); // 4800 × 12000 px ≈ 150 dpi a 80 × 200 cm
  await alta.screenshot({ path: join(dir, "pendon-imprenta-150dpi.png") });
  await alta.screenshot({ path: join(dir, "pendon-imprenta-150dpi.jpg"), type: "jpeg", quality: 92 });
  listos.push("pendon-80x200cm.pdf, pendon-imprenta-150dpi.png, pendon-imprenta-150dpi.jpg, pendon-vista-previa.png");
}
if (elegido.folleto) {
  const f = `folleto-opcion-${elegido.folleto}.html`;
  mkdirSync(dir, { recursive: true });
  const pdf = await abrir(f, FOLLETO, 1);
  await pdf.pdf({ path: join(dir, "folleto-triptico-carta.pdf"), width: "11in", height: "8.5in", printBackground: true });
  const alta = await abrir(f, FOLLETO, 3.125); // 300 dpi
  await alta.evaluate(() => document.querySelectorAll(".guia").forEach((g) => (g.style.display = "none")));
  const lados = alta.locator(".hoja");
  await lados.nth(0).screenshot({ path: join(dir, "folleto-exterior-300dpi.png") });
  await lados.nth(1).screenshot({ path: join(dir, "folleto-interior-300dpi.png") });
  await lados.nth(0).screenshot({ path: join(dir, "folleto-exterior-300dpi.jpg"), type: "jpeg", quality: 92 });
  await lados.nth(1).screenshot({ path: join(dir, "folleto-interior-300dpi.jpg"), type: "jpeg", quality: 92 });
  listos.push("folleto-triptico-carta.pdf, folleto-exterior/interior-300dpi.png y .jpg");
}

await browser.close();
console.log(`Listo. WhatsApp: ${bonito}. Vistas previas en docs/feria/opciones/`);
for (const l of listos) console.log("Imprenta (docs/feria/imprenta/): " + l);
