import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { addDays, animalDocLabel, canManageTeam, fichaHtml, inviteUrl, shortDate, todayDay, type Animal, type AnimalEvent, type Lot, type MilkRecord, type Product } from "@trazagro/shared";
import type { Db } from "./db";
import { farmRoles } from "./sync";
import { referralCode } from "./referrals";
import { photoBase64, type PhotoStore } from "./storage";

/** How long a shared link keeps working. */
export const SHARE_DAYS = 30;

const Body = z.object({ farmId: z.string().min(1).max(64), animalId: z.string().min(1).max(64) });

/** Where the QR and the button send people to get the app (the same page as the app's own QR). */
export const APP_URL = process.env.APP_DOWNLOAD_URL ?? "https://trazagro.com/app";

let qr: Promise<string> | undefined;
/** QR to download the app, made once (inline SVG in the brand's green). */
const appQr = () => (qr ??= QRCode.toString(APP_URL, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1B5E20", light: "#FFFFFF" } }));

/**
 * Card at the bottom of the pages of a link that no longer works (revoked, sent by mistake, expired): instead of a dead
 * end, an invitation to the app. The QR is for a page opened on a computer; on a phone, the button. Not printed.
 */
const downloadCard = (svg: string) => `<style>
.dl{max-width:560px;margin:28px auto 8px;padding:20px;border-radius:24px;background:linear-gradient(135deg,#1B5E20,#2E7D32);color:#fff;display:flex;gap:18px;align-items:center;font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;box-shadow:0 10px 30px rgba(27,94,32,.25);text-align:left}
.dl .qr{flex:0 0 120px;width:120px;height:120px;background:#fff;border-radius:16px;padding:8px}.dl .qr svg{width:100%;height:100%;display:block}
.dl h3{margin:0 0 6px;font-size:19px;line-height:1.2;color:#fff}.dl h3 b{color:#C5E1A5}.dl p{margin:0 0 12px;font-size:14px;line-height:1.45;color:#E8F5E9}
.dl a{display:inline-block;background:#C5E1A5;color:#1B5E20;font-weight:800;font-size:15px;text-decoration:none;padding:11px 20px;border-radius:999px}
.dl small{display:block;margin-top:8px;font-size:12px;color:#C8E6C9}
@media (max-width:520px){.dl{flex-direction:column;text-align:center}.dl .qr{flex-basis:auto}}
@media print{.dl{display:none}}
</style><aside class="dl" aria-label="Descarga TrazAgro"><div class="qr">${svg}</div><div>
<h3>Lleva la historia de tus animales en el <b>celular</b></h3>
<p>Vacunas, pesajes, partos y retiros de cada animal, siempre a la mano. Gratis y funciona sin señal.</p>
<a href="${APP_URL}" rel="noopener">Descargar TrazAgro</a><small>Escanea el código con la cámara de tu celular</small></div></aside>`;

/**
 * The animal's profile photo for its link, as the app shows it: the newest photo of the animal itself (not one of an
 * event, a product or a receipt). Only image types go in the page; none means the page shows the ear tag instead.
 */
/** The papers of an animal (certificado de pureza…), by name and date: the link names them, the files stay private. */
export async function animalPapers(db: Db, farmId: string, animalId: string): Promise<{ label: string; date: string }[]> {
  const rows = await db.query<{ doc: string; created_at: string }>(
    "SELECT doc, created_at FROM photos WHERE farm_id = $1 AND animal_id = $2 AND doc IS NOT NULL AND deleted_at IS NULL ORDER BY created_at", [farmId, animalId]);
  return rows.map((r) => ({ label: animalDocLabel(r.doc), date: String(r.created_at).slice(0, 10) }));
}

export async function profilePhoto(db: Db, farmId: string, animalId: string, store?: PhotoStore): Promise<string | undefined> {
  const [p] = await db.query<{ mime: string; data: string | null; stored: string | null }>(
    `SELECT mime, data, stored FROM photos WHERE farm_id = $1 AND animal_id = $2 AND event_id IS NULL AND product_id IS NULL AND movement_id IS NULL AND doc IS NULL AND deleted_at IS NULL
     ORDER BY created_at DESC LIMIT 1`, [farmId, animalId]);
  if (!p || !/^image\/(jpeg|png|webp)$/.test(p.mime)) return undefined;
  // Without its photo the ficha is still worth opening.
  const data = await photoBase64(store, p).catch(() => "");
  return /^[A-Za-z0-9+/=]+$/.test(data) ? `data:${p.mime};base64,${data}` : undefined;
}

type Mood = "missing" | "expired" | "gone";

/** The friendly cow of the error pages: looking around with a magnifier, next to an hourglass, or by an empty corral. */
const cow = (mood: Mood) => `<svg class="cow" viewBox="0 0 220 200" role="img" aria-hidden="true">
<ellipse cx="110" cy="186" rx="70" ry="8" fill="#1B5E20" opacity=".10"/>
<g class="head">
  <ellipse cx="52" cy="70" rx="24" ry="12" fill="#F2E6D8" transform="rotate(-24 52 70)"/>
  <ellipse cx="168" cy="70" rx="24" ry="12" fill="#F2E6D8" transform="rotate(24 168 70)"/>
  <path d="M78 46 q-8 -22 6 -30" stroke="#C9B79C" stroke-width="9" fill="none" stroke-linecap="round"/>
  <path d="M142 46 q8 -22 -6 -30" stroke="#C9B79C" stroke-width="9" fill="none" stroke-linecap="round"/>
  <rect x="62" y="40" width="96" height="110" rx="46" fill="#fff" stroke="#E4DCCD" stroke-width="3"/>
  <path d="M70 66 q14 -20 34 -10 q-6 22 -30 22 z" fill="#2E2A25"/>
  <path d="M150 104 q-16 6 -14 22 q14 2 18 -10 z" fill="#2E2A25"/>
  <g class="eyes"><circle cx="92" cy="90" r="6" fill="#1F2A1F"/><circle cx="128" cy="90" r="6" fill="#1F2A1F"/>
  <circle cx="94" cy="88" r="2" fill="#fff"/><circle cx="130" cy="88" r="2" fill="#fff"/></g>
  <rect x="74" y="114" width="72" height="40" rx="20" fill="#F4C7C3"/>
  <ellipse cx="96" cy="132" rx="5" ry="7" fill="#C98C86"/><ellipse cx="124" cy="132" rx="5" ry="7" fill="#C98C86"/>
</g>
${mood === "missing" ? `<g class="lupa"><circle cx="176" cy="132" r="20" fill="#E8F5E9" fill-opacity=".7" stroke="#1B5E20" stroke-width="7"/>
  <path d="M190 148 l18 20" stroke="#1B5E20" stroke-width="10" stroke-linecap="round"/></g>
  <text class="q" x="24" y="40" font-size="34" font-weight="800" fill="#7CB342">?</text>`
: mood === "expired" ? `<g class="reloj" transform="translate(176 120)">
  <path d="M-18 -30 h36 M-18 30 h36" stroke="#8D6E63" stroke-width="6" stroke-linecap="round"/>
  <path d="M-14 -27 q0 20 14 27 q-14 7 -14 27 h28 q0 -20 -14 -27 q14 -7 14 -27 z" fill="#FFF8E1" stroke="#8D6E63" stroke-width="4"/>
  <path class="arena-a" d="M-9 -20 h18 q-2 12 -9 18 q-7 -6 -9 -18z" fill="#F9A825"/>
  <path class="arena-b" d="M-10 25 h20 q-3 -9 -10 -12 q-7 3 -10 12z" fill="#F9A825"/></g>`
: `<g transform="translate(150 150)"><path d="M0 0 v-40 M50 0 v-40 M-4 -30 h58 M-4 -14 h58" stroke="#8D6E63" stroke-width="6" stroke-linecap="round"/></g>`}
</svg>`;

/** Pages for links that don't work: kind words, a small animation (still for people who ask for less motion), no data. */
const page = (title: string, text: string, mood: Mood = "missing", qrSvg = "") => `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#1B5E20"><title>${title} · TrazAgro</title><style>
*{box-sizing:border-box}body{font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;background:radial-gradient(120% 80% at 50% 0%,#E8F5E9 0%,#F7F5EF 60%);color:#1F2A1F;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px}
main{max-width:400px;width:100%;text-align:center;animation:in .6s cubic-bezier(.2,.8,.2,1) both}
.brand{font-weight:800;font-size:18px;letter-spacing:-.3px;color:#1B5E20;margin-bottom:8px}.brand b{color:#7CB342}
.cow{width:220px;height:200px;display:block;margin:0 auto}
.head{transform-origin:110px 150px;animation:look 3.2s ease-in-out infinite}
.eyes{transform-origin:110px 90px;animation:blink 4s infinite}
.lupa{transform-origin:176px 132px;animation:search 2.4s ease-in-out infinite}
.q{animation:float 2.4s ease-in-out infinite}
.reloj{animation:flip 3s ease-in-out infinite}.arena-a{transform-origin:0 -2px;animation:drain 3s linear infinite}.arena-b{transform-origin:0 25px;animation:fill 3s linear infinite}
h1{font-size:26px;line-height:1.15;color:#1B5E20;margin:18px 0 10px;letter-spacing:-.4px}
p{font-size:16px;line-height:1.5;color:#4A5A4A;margin:0 auto 22px;max-width:330px}
@keyframes in{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes look{0%,100%{transform:rotate(0)}25%{transform:rotate(-6deg)}75%{transform:rotate(6deg)}}
@keyframes blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
@keyframes search{0%,100%{transform:translate(0,0)}25%{transform:translate(-10px,-8px)}50%{transform:translate(4px,-14px)}75%{transform:translate(8px,2px)}}
@keyframes float{0%,100%{transform:translateY(0);opacity:.6}50%{transform:translateY(-8px);opacity:1}}
@keyframes flip{0%,80%{transform:translate(176px,120px) rotate(0)}100%{transform:translate(176px,120px) rotate(180deg)}}
@keyframes drain{0%{transform:scaleY(1)}80%,100%{transform:scaleY(0)}}@keyframes fill{0%{transform:scaleY(0)}80%,100%{transform:scaleY(1)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style></head>
<body><main><div class="brand">Traz<b>Agro</b></div>${cow(mood)}<h1>${title}</h1><p>${text}</p>
${downloadCard(qrSvg)}</main></body></html>`;

/**
 * Read-only links to an animal's ficha. The owner or an admin creates one from the app (and can revoke them); whoever opens
 * the link sees the same page as the PDF, built from what the farm has synced. Links expire after SHARE_DAYS.
 */
export function shareRoutes(app: FastifyInstance, db: Db, publicUrl?: string, store?: PhotoStore) {
  app.post("/share/animal", { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = Body.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Faltan datos del animal" });
    const { farmId, animalId } = body.data;
    const role = (await farmRoles(db, req.user.sub)).get(farmId);
    // A link opens the ficha to anyone who has it: only those who run the farm hand those out.
    if (!role || !canManageTeam(role)) return reply.code(403).send({ error: "Solo el dueño o un administrador pueden crear enlaces de la finca" });
    const [animal] = await db.query("SELECT 1 FROM records WHERE table_name = 'animals' AND id = $1 AND farm_id = $2", [animalId, farmId]);
    if (!animal) return reply.code(404).send({ error: "Este animal todavía no está en la nube. Sincroniza y vuelve a intentar." });
    const token = randomBytes(18).toString("base64url");
    const expires = new Date(Date.now() + SHARE_DAYS * 86_400_000);
    await db.query("INSERT INTO share_links (token, farm_id, animal_id, created_by, expires_at) VALUES ($1, $2, $3, $4, $5)",
      [token, farmId, animalId, req.user.sub, expires.toISOString()]);
    const base = publicUrl ?? `${req.protocol}://${req.headers.host}`;
    return { url: `${base}/f/${token}`, expiresAt: expires.toISOString() };
  });

  /** Ends every link of an animal at once (sent to the wrong person, or the deal fell through). */
  app.delete("/share/animal", { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = Body.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Faltan datos del animal" });
    const { farmId, animalId } = body.data;
    const role = (await farmRoles(db, req.user.sub)).get(farmId);
    if (!role || !canManageTeam(role)) return reply.code(403).send({ error: "Solo el dueño o un administrador pueden anular enlaces" });
    const gone = await db.query("DELETE FROM share_links WHERE farm_id = $1 AND animal_id = $2 AND expires_at > now() RETURNING token", [farmId, animalId]);
    return { revoked: gone.length };
  });

  app.get<{ Params: { token: string } }>("/f/:token", async (req, reply) => {
    reply.type("text/html; charset=utf-8");
    // The token in the address is the key: search engines must not list it, and links on the page must not
    // send it to other sites (Referer). No other site may show the ficha inside a frame.
    reply.header("x-robots-tag", "noindex, nofollow").header("referrer-policy", "no-referrer")
      .header("x-frame-options", "DENY").header("x-content-type-options", "nosniff");
    const [link] = await db.query<{ farm_id: string; animal_id: string; expires_at: string | Date; created_by: string }>(
      "SELECT farm_id, animal_id, expires_at, created_by FROM share_links WHERE token = $1", [req.params.token],
    );
    if (!link) return reply.code(404).send(page("¡Uy! Esta vaca no está por aquí", "Este enlace ya no existe: puede que lo hayan anulado o que te llegara por error o incompleto. Si necesitas la ficha, pídele a quien te lo envió uno nuevo.", "missing", await appQr()));
    const expires = new Date(link.expires_at);
    if (expires.getTime() < Date.now()) return reply.code(410).send(page("Este enlace ya cumplió su tiempo", "Los enlaces de una ficha duran " + SHARE_DAYS + " días, para cuidar los datos de la finca. Pídele a quien te lo envió uno nuevo: le toma un segundo.", "expired", await appQr()));

    const rows = await db.query<{ table_name: string; payload: Record<string, unknown> }>(
      `SELECT table_name, payload FROM records WHERE farm_id = $1 AND (
         (table_name = 'animals') OR (table_name IN ('farms', 'lots', 'products')) OR
         (table_name IN ('events', 'milk') AND payload->>'animalId' = $2))`,
      [link.farm_id, link.animal_id],
    );
    const of = <T>(t: string) => rows.filter((r) => r.table_name === t).map((r) => r.payload as T);
    const animals = of<Animal>("animals");
    const animal = animals.find((a) => a.id === link.animal_id);
    if (!animal) return reply.code(404).send(page("Este animal ya no está en la finca", "Puede que lo hayan vendido o sacado del registro. Pregúntale a quien te envió el enlace.", "gone", await appQr()));
    const today = todayDay();
    const mother = animal.motherId ? animals.find((a) => a.id === animal.motherId) : undefined;
    const milk = of<MilkRecord>("milk").filter((m) => !m.deleted && m.date > addDays(today, -7));
    const days = new Set(milk.map((m) => m.date)).size;
    reply.header("cache-control", "no-store");
    // «¿Quieres esto para tu finca?» with the code of whoever shared the link, and a QR to the app with that code.
    const code = await referralCode(db, link.created_by).catch(() => undefined);
    const invite = code ? { code, url: inviteUrl(APP_URL, code) } : undefined;
    const qrApp = invite ? await QRCode.toString(invite.url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1B5E20", light: "#FFFFFF" } }).catch(() => undefined) : undefined;
    return fichaHtml({
      invite, qrApp,
      animal, events: of<AnimalEvent>("events").filter((e) => !e.deleted), products: of<Product>("products"), today, photo: await profilePhoto(db, link.farm_id, animal.id, store),
      papers: await animalPapers(db, link.farm_id, animal.id),
      farmName: (of<{ name?: string }>("farms")[0]?.name) ?? undefined,
      lotName: of<Lot>("lots").find((l) => l.id === animal.lotId)?.name,
      motherLabel: mother ? `${mother.name ?? ""}${mother.tagVisual ? ` #${mother.tagVisual}` : ""}`.trim() : undefined,
      milkAvg: days ? milk.reduce((n, m) => n + m.liters, 0) / days : undefined,
      note: `Enlace de solo lectura · válido hasta el ${shortDate(expires.toISOString().slice(0, 10))}`,
    });
  });
}
