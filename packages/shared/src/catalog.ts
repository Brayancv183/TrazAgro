import { GPS_MONTHLY } from "./plans";

/**
 * TrazAgro catalog (COP), shared by the app (Tienda, Suscripción, Mapa), the server and the admin panel.
 * `service` items are monthly services, not goods: they never go into the inventory when an order arrives.
 * `icon` is the name of an icon of the app (apps/mobile/src/ui/Icon.tsx); OFFER_ICONS lists the ones an offer may use.
 */
export interface CatalogItem { id: string; name: string; detail: string; price: number; icon: string; group: "rfid" | "gps"; service?: boolean }
export interface QuotedItem { id: string; name: string; detail: string; icon: string; cat: "sanidad" | "equipos" }

export const CATALOG: CatalogItem[] = [
  { id: "rfid", name: "Par de aretes con chip", detail: "134,2 kHz · estándar para bovinos", price: 14000, icon: "tag", group: "rfid" },
  { id: "kit-rfid", name: "Kit finca de aretes", detail: "50 pares de aretes con chip + registro en la app", price: 950000, icon: "box", group: "rfid" },
  { id: "lector", name: "Lector de chips Bluetooth", detail: "Lee el arete y lo escribe en la app", price: 249000, icon: "scan", group: "rfid" },
  { id: "gps", name: "Orejera GPS LoRa", detail: "Ubicación del animal · funciona con el Plan GPS", price: 250000, icon: "gps", group: "gps" },
  { id: "gps-plan", name: "Plan GPS (1 collar, 1 mes)", detail: "Mapa, geocerca y aviso si sale del potrero · se suma a cualquier plan", price: GPS_MONTHLY, icon: "gps", group: "gps", service: true },
  { id: "gateway", name: "Gateway LoRa + instalación", detail: "Uno por finca, usa el internet de la casa", price: 1300000, icon: "gps", group: "gps" },
];

/** Farm supplies and equipment sold on quote: the advisor confirms brand, price and delivery. */
export const QUOTED: QuotedItem[] = [
  { id: "sal", name: "Sal mineralizada", detail: "Bulto de 40 kg · según tu zona", icon: "box", cat: "sanidad" },
  { id: "desparasitante", name: "Desparasitante", detail: "Ivermectina, albendazol y otros", icon: "drop", cat: "sanidad" },
  { id: "vacunas", name: "Vacunas del ciclo", detail: "Aftosa, brucelosis, carbón", icon: "syringe", cat: "sanidad" },
  { id: "jeringas", name: "Jeringas y agujas", detail: "Desechables y automáticas", icon: "syringe", cat: "sanidad" },
  { id: "bascula", name: "Báscula ganadera digital", detail: "Se conecta a la app por Bluetooth", icon: "scale", cat: "equipos" },
  { id: "cerca", name: "Cerca eléctrica", detail: "Impulsor solar, cinta y aisladores", icon: "layers", cat: "equipos" },
  { id: "bebedero", name: "Bebederos y comederos", detail: "Plásticos y de concreto", icon: "milk", cat: "equipos" },
];

/** Screens where an offer may show up inside the module (OfferNudge in the app). */
export const OFFER_PLACES = ["inicio", "animales", "salud", "inventario", "leche", "reproduccion"] as const;
export type OfferPlace = (typeof OFFER_PLACES)[number];
export const OFFER_PLACE_NAMES: Record<OfferPlace, string> = {
  inicio: "Inicio", animales: "Animales", salud: "Salud y retiros", inventario: "Inventario", leche: "Leche", reproduccion: "Reproducción",
};

/** Icons an offer may use (they exist in the app's Icon set). */
export const OFFER_ICONS = ["tag", "scan", "syringe", "milk", "box", "drop", "gps", "scale", "layers"] as const;

/**
 * An offer: shown at the top of the Tienda, on Inicio and inside the module where it helps (`where`). In a module
 * the screen supplies the fact from the farm's own data («Te faltan 5 vacunas de aftosa») and the offer adds
 * `action`: without a real need nothing shows. `pct` off the catalog price until `until`; offers on quoted items
 * (`quoteId`) have no price; an offer with neither (reponer) opens the Tienda with the restock list.
 */
export interface Offer {
  id: string; productId?: string; quoteId?: string; pct: number; title: string; detail: string; until: string;
  where: OfferPlace[]; action: string; ask: string; icon: string;
}

/**
 * Offers the app ships with. The server starts its table with them, and the admin panel publishes changes from
 * then on (GET /offers); the app falls back to these when it has never reached the server.
 */
export const DEFAULT_OFFERS: Offer[] = [
  { id: "of-kit", productId: "kit-rfid", pct: 10, title: "Kit finca de aretes con 10 % menos", detail: "50 pares para identificar todo tu hato", until: "2026-12-31",
    where: ["inicio", "animales"], action: "Identifícalos con el kit de 50 pares de aretes con chip", ask: "Pedir el kit", icon: "tag" },
  { id: "of-lector", productId: "lector", pct: 15, title: "Lector de chips con 15 % menos", detail: "Lee el arete y lo escribe solo en la app", until: "2026-12-31",
    where: ["animales"], action: "Con el lector de chips no vuelves a escribir un número: lo lee y lo pone solo", ask: "Ver el lector", icon: "scan" },
  { id: "of-vacunas", quoteId: "vacunas", pct: 0, title: "Vacunas del ciclo", detail: "Cotiza aftosa y brucelosis con tu asesor", until: "2026-12-31",
    where: ["salud", "reproduccion"], action: "Cotízalas en la Tienda y te llegan a la finca", ask: "Cotizar vacunas", icon: "syringe" },
  { id: "of-sal", quoteId: "sal", pct: 0, title: "Sal mineralizada", detail: "Bulto de 40 kg con entrega en tu finca", until: "2026-12-31",
    where: ["leche"], action: "Revisa la sal mineralizada: si falta, la producción baja", ask: "Cotizar sal", icon: "milk" },
  { id: "of-reponer", pct: 0, title: "Reponer insumos", detail: "Lo agotado, lo que llegó al mínimo y lo que vence", until: "2099-12-31",
    where: ["inventario"], action: "Pídelos en un solo pedido, con la lista ya armada", ask: "Armar el pedido", icon: "box" },
];

/**
 * Offer ids the app's screens ask for by name (OfferNudge offer="..."). Deleting one of these in the panel only
 * hides it; changing its text and dates is what the panel is for.
 */
export const BUILT_IN_OFFER_IDS = DEFAULT_OFFERS.map((o) => o.id);
