import type { IconName } from "../Icon";

/** TrazAgro hardware catalog (prices from the business plan, COP). Shared by Tienda, Suscripción and Mapa. */
export const CATALOG: { id: string; name: string; detail: string; price: number; icon: IconName; group: "rfid" | "gps" }[] = [
  { id: "rfid", name: "Par de aretes con chip", detail: "134,2 kHz · estándar para bovinos", price: 14000, icon: "tag", group: "rfid" },
  { id: "kit-rfid", name: "Kit finca de aretes", detail: "50 pares de aretes con chip + registro en la app", price: 950000, icon: "box", group: "rfid" },
  { id: "lector", name: "Lector de chips Bluetooth", detail: "Lee el arete y lo escribe en la app", price: 249000, icon: "scan", group: "rfid" },
  { id: "gps", name: "Orejera GPS LoRa", detail: "Ubicación del animal, $0 al mes", price: 250000, icon: "gps", group: "gps" },
  { id: "gateway", name: "Gateway LoRa + instalación", detail: "Uno por finca, usa el internet de la casa", price: 1300000, icon: "gps", group: "gps" },
];

/** Farm supplies and equipment sold on quote: the advisor confirms brand, price and delivery. */
export const QUOTED: { id: string; name: string; detail: string; icon: IconName; cat: "sanidad" | "equipos" }[] = [
  { id: "sal", name: "Sal mineralizada", detail: "Bulto de 40 kg · según tu zona", icon: "box", cat: "sanidad" },
  { id: "desparasitante", name: "Desparasitante", detail: "Ivermectina, albendazol y otros", icon: "drop", cat: "sanidad" },
  { id: "vacunas", name: "Vacunas del ciclo", detail: "Aftosa, brucelosis, carbón", icon: "syringe", cat: "sanidad" },
  { id: "jeringas", name: "Jeringas y agujas", detail: "Desechables y automáticas", icon: "syringe", cat: "sanidad" },
  { id: "bascula", name: "Báscula ganadera digital", detail: "Se conecta a la app por Bluetooth", icon: "scale", cat: "equipos" },
  { id: "cerca", name: "Cerca eléctrica", detail: "Impulsor solar, cinta y aisladores", icon: "layers", cat: "equipos" },
  { id: "bebedero", name: "Bebederos y comederos", detail: "Plásticos y de concreto", icon: "milk", cat: "equipos" },
];

/** Screens where an offer may show up as a small, closable note (OfferNudge). */
export type OfferPlace = "inicio" | "animales" | "salud" | "inventario" | "leche" | "escanear" | "reproduccion";

/**
 * Current offers: shown at the top of the Tienda, on Inicio and, with their own words, in the screen where they help
 * (`where` + `nudge`). `pct` off the catalog price until `until`; offers on quoted items (`quoteId`) have no price.
 * Later the admin panel will publish these from the server; until then they live here.
 */
export const OFFERS: { id: string; productId?: string; quoteId?: string; pct: number; title: string; detail: string; until: string; where: OfferPlace[]; nudge: string }[] = [
  { id: "of-lector", productId: "lector", pct: 15, title: "Lector de chips con 15 % menos", detail: "Lee el arete y lo escribe solo en la app", until: "2026-12-31",
    where: ["animales", "escanear"], nudge: "¿Escribes los aretes a mano? El lector de chips lo hace solo, hoy con 15 % menos." },
  { id: "of-kit", productId: "kit-rfid", pct: 10, title: "Kit finca de aretes con 10 % menos", detail: "50 pares para identificar todo tu hato", until: "2026-12-31",
    where: ["inicio", "animales"], nudge: "Identifica todo tu hato: kit de 50 pares de aretes con 10 % menos." },
  { id: "of-vacunas", quoteId: "vacunas", pct: 0, title: "Vacunas del ciclo", detail: "Cotiza aftosa y brucelosis con tu asesor", until: "2026-12-31",
    where: ["salud", "reproduccion"], nudge: "Se acerca el ciclo de vacunación: cotiza las vacunas sin salir de la app." },
  { id: "of-sal", quoteId: "sal", pct: 0, title: "Sal mineralizada", detail: "Bulto de 40 kg con entrega en tu finca", until: "2026-12-31",
    where: ["leche", "inventario"], nudge: "Más leche con buena sal mineralizada: pide tu bulto con entrega en la finca." },
];

/** Price after the best of the offer and the plan discount (they do not add up). */
export function unitPrice(id: string, price: number, planPct: number, today: string) {
  const offer = OFFERS.find((o) => o.productId === id && o.until >= today);
  const pct = Math.max(offer?.pct ?? 0, planPct);
  return { price: Math.round((price * (100 - pct)) / 100 / 100) * 100, pct, offer };
}
