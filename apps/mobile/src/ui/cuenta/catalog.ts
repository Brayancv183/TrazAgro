import { CATALOG as ALL, QUOTED as QUOTES, type CatalogItem, type Offer, type QuotedItem } from "@trazagro/shared";
import type { IconName } from "../Icon";
import { getOffers } from "../../lib/offers";

/**
 * TrazAgro catalog (COP): the data lives in @trazagro/shared (packages/shared/src/catalog.ts), here with the app's
 * icon type. Offers come from the admin panel through the server (lib/offers.ts), with the shipped ones as fallback.
 */
export const CATALOG = ALL as (Omit<CatalogItem, "icon"> & { icon: IconName })[];
export const QUOTED = QUOTES as (Omit<QuotedItem, "icon"> & { icon: IconName })[];
export type { OfferPlace } from "@trazagro/shared";
export type AppOffer = Omit<Offer, "icon"> & { icon: IconName };

/** Price after the best of the offer and the plan discount (they do not add up). */
export function unitPrice(id: string, price: number, planPct: number, today: string, offers: AppOffer[] = getOffers()) {
  const offer = offers.find((o) => o.productId === id && o.until >= today);
  const pct = Math.max(offer?.pct ?? 0, planPct);
  return { price: Math.round((price * (100 - pct)) / 100 / 100) * 100, pct, offer };
}
