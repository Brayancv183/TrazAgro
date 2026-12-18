import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useSQLiteContext } from "expo-sqlite";
import { DEFAULT_OFFERS, OFFER_ICONS, OFFER_PLACES } from "@trazagro/shared";
import { getPref, setPref } from "../db/core";
import type { AppOffer } from "../ui/cuenta/catalog";
import { API_URL } from "./api";

/**
 * Offers of the Tienda, Inicio and the modules. The admin panel publishes them on the server (GET /offers, no
 * session needed); the app keeps the last copy it got, so they also show without signal. Until it reaches the server
 * once it uses the ones it shipped with.
 */
const PREF = "offers:server";
let current = DEFAULT_OFFERS as AppOffer[];
const listeners = new Set<() => void>();
const set = (list: AppOffer[]) => { current = list; listeners.forEach((fn) => fn()); };

export const getOffers = () => current;

export function useOffers(): AppOffer[] {
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, getOffers, getOffers);
}

/** Keeps only well-formed offers: a broken one from the server must never break a screen. */
function clean(raw: unknown): AppOffer[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const icons: readonly string[] = OFFER_ICONS;
  const places: readonly string[] = OFFER_PLACES;
  return raw.filter((o): o is AppOffer =>
    !!o && typeof o.id === "string" && typeof o.title === "string" && typeof o.detail === "string" && typeof o.until === "string"
    && typeof o.pct === "number" && typeof o.action === "string" && typeof o.ask === "string" && icons.includes(o.icon)
    && Array.isArray(o.where) && o.where.every((w: unknown) => places.includes(w as string)));
}

async function refresh(save: (json: string) => Promise<void>) {
  if (!API_URL) return;
  try {
    const res = await fetch(`${API_URL}/offers`);
    if (!res.ok) return;
    const list = clean(await res.json());
    if (!list) return;
    set(list);
    await save(JSON.stringify(list));
  } catch {
    // No signal: the saved copy stays.
  }
}

/** Loads the saved offers and asks the server for new ones on opening the app and on coming back to it. */
export function OffersLoader() {
  const db = useSQLiteContext();
  useEffect(() => {
    let alive = true;
    const save = (json: string) => setPref(db, PREF, json);
    getPref(db, PREF).then((saved) => {
      if (!alive || !saved) return;
      try {
        const list = clean(JSON.parse(saved));
        if (list) set(list);
      } catch {
        // A damaged copy is ignored; the next refresh replaces it.
      }
    }).finally(() => { if (alive) refresh(save); });
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") refresh(save); });
    return () => { alive = false; sub.remove(); };
  }, [db]);
  return null;
}
