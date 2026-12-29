import { Linking } from "react-native";
import type { SQLiteDatabase } from "expo-sqlite";
import type { Alert, SyncTable } from "@trazagro/shared";
import { getPref, setPref } from "../db/repo";

/** Kinds of alert the farmer can turn on or off (the part of Alert.id before ":"). */
export const ALERT_KINDS: { id: string; label: string; detail: string; needs?: SyncTable }[] = [
  { id: "brote", label: "Posible brote", detail: "Varios animales del mismo lote enfermos de lo mismo en una semana" },
  { id: "retiro", label: "Días de retiro", detail: "Animales que no pueden vender leche o carne" },
  { id: "duplicado", label: "Aretes repetidos", detail: "Dos animales con el mismo número" },
  { id: "arete", label: "Animales sin arete", detail: "Lo exige el ICA" },
  { id: "pesaje", label: "Pesajes atrasados", detail: "Más de 60 días sin pesar" },
  { id: "parto", label: "Parto atrasado", detail: "Pasó la fecha esperada y no hay nada anotado" },
  { id: "cupo", label: "Lote lleno", detail: "Hay más animales de los que caben en el potrero" },
  { id: "rotar", label: "Rotación de potreros", detail: "Toca sacar el ganado del lote" },
  { id: "listo", label: "Potrero descansado", detail: "Listo para volver a usarse" },
  { id: "vence", label: "Productos por vencer", detail: "Vencidos o en los próximos 30 días", needs: "products" },
  { id: "stock", label: "Productos agotados", detail: "Se acabó en el inventario", needs: "products" },
  { id: "minimo", label: "Stock mínimo", detail: "Quedan pocas unidades", needs: "products" },
  { id: "ica", label: "Novedades para el ICA", detail: "Nacimientos, ingresos y salidas por reportar" },
];

export const alertKind = (a: Alert) => a.id.split(":")[0]!;

export async function getAlertsOff(db: SQLiteDatabase, farmId: string): Promise<Set<string>> {
  try { return new Set(JSON.parse((await getPref(db, `alerts-off:${farmId}`)) ?? "[]") as string[]); } catch { return new Set(); }
}

export async function setAlertsOff(db: SQLiteDatabase, farmId: string, off: Set<string>) {
  await setPref(db, `alerts-off:${farmId}`, JSON.stringify([...off]));
}

/**
 * The alerts this person sees: without the kinds they turned off, and inventory alerts only for roles that handle
 * the inventory (a vaquero does not get "Se acabó la Ivermectina").
 */
export function visibleAlerts(alerts: Alert[], off: Set<string>, can: (t: SyncTable) => boolean): Alert[] {
  return alerts.filter((a) => {
    const kind = ALERT_KINDS.find((k) => k.id === alertKind(a));
    if (off.has(alertKind(a))) return false;
    return !kind?.needs || can(kind.needs);
  });
}

/** Opens WhatsApp with the text so the person picks who gets it (the mayordomo, the vet…). */
export const sendByWhatsApp = (text: string) => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`).catch(() => undefined);
