// Every screen at several window sizes: what sticks out on the right (cut off) and buttons inside buttons.
// node e2e/pantallas.mjs <carpeta de capturas> <ancho>x<alto> [ruta…]   Needs the app, and the server for the computer sizes (sign-in).
import { mkdirSync } from "node:fs";
import { API, closeBrowser, openApp } from "./harness.mjs";

const [out, size, ...only] = process.argv.slice(2);
const [width, height] = size.split("x").map(Number);
const ROUTES = ["/", "/animales", "/alertas", "/modulos", "/escanear", "/agenda", "/evento/nuevo", "/pesajes", "/reproduccion", "/leche", "/salud", "/metricas", "/costos", "/reportes",
  "/inventario", "/lotes", "/mapa", "/tienda", "/suscripcion", "/vetconecta", "/fotos", "/papelera", "/ica", "/fincas", "/finca/nueva", "/cuenta", "/equipo", "/ajustes",
  "/animal/nuevo", "/animal/rapido", "/animal/compartir", "/animal/demo-a-rosa", "/animal/editar?id=demo-a-rosa", "/animal/baja?id=demo-a-rosa"];
mkdirSync(out, { recursive: true });

const a = await openApp({ onboard: false });
if (process.env.E2E_API_PROXY) {
  await a.context.route(`${API}/**`, async (r) => {
    const res = await r.fetch({ url: r.request().url().replace(API, process.env.E2E_API_PROXY) }).catch(() => null);
    return res ? r.fulfill({ response: res }) : r.abort();
  });
}
await a.page.waitForURL("**/bienvenida", { timeout: 60000 });
await a.page.getByText("Saltar").click(); await a.page.getByRole("checkbox").click();
await a.page.getByText("Explorar con la finca de prueba").click(); await a.wait(1500);
if (width >= 960) {
  await a.go("/cuenta");
  await a.fill("Ej: 315 444 0099", "31" + String(Date.now()).slice(-8));
  await a.tap("Enviarme el código por SMS", 1500);
  await a.fill("••••••", (await a.text()).match(/tu código es (\d{6})/)?.[1]); await a.tap("Entrar", 3000);
}
// An empty farm shows other things (first steps, empty lists): FINCA_NUEVA=1 checks them.
if (process.env.FINCA_NUEVA) {
  await a.go("/finca/nueva");
  await a.fill("Ej: Finca La Esperanza", "Finca vacía"); await a.fill("Ej: Montería", "Garzón"); await a.fill("Ej: Córdoba", "Huila");
  await a.tap("Guardar finca", 2500);
}
await a.page.setViewportSize({ width, height }); await a.wait(600);
let bad = 0;
for (const r of only.length ? only : ROUTES) {
  await a.go(r); await a.wait(300);
  const found = await a.page.evaluate(() => {
    const W = innerWidth, seen = [], nested = new Set();
    const name = (e) => (e.getAttribute("aria-label") || e.innerText || e.tagName).trim().replace(/\s+/g, " ").slice(0, 50);
    for (const b of document.querySelectorAll("button button")) nested.add(`${name(b.parentElement.closest("button"))} > ${name(b)}`);
    for (const e of document.querySelectorAll("body *")) {
      if (!e.offsetParent || !(e.matches("button,input,a,[role]") || [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))) continue;
      const box = e.getBoundingClientRect();
      if (!box.width || !box.height || box.bottom < 0 || box.top > innerHeight * 3) continue;
      // The narrowest ancestor that cuts it, unless that one can be scrolled sideways.
      let right = W, scroll = false;
      for (let p = e.parentElement; p; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if (o === "auto" || o === "scroll") { if (p.scrollWidth > p.clientWidth + 1) { scroll = true; break; } }
        if (o !== "visible") right = Math.min(right, p.getBoundingClientRect().right);
      }
      if (!scroll && box.right > right + 1.5) seen.push(`${name(e)} (+${Math.round(box.right - right)} px)`);
    }
    return { cut: [...new Set(seen)].slice(0, 6), nested: [...nested].slice(0, 4), url: location.pathname };
  });
  if (found.cut.length || found.nested.length) { bad++; console.log(`${size} ${r}${found.url !== r.split("?")[0] ? ` -> ${found.url}` : ""}`, JSON.stringify({ cortado: found.cut, botones: found.nested })); }
  await a.page.screenshot({ path: `${out}/${size}_${r.replace(/\W+/g, "_")}.jpeg`, type: "jpeg", quality: 60 });
}
console.log(`${size}: ${bad} pantallas con problemas`);
await closeBrowser();
