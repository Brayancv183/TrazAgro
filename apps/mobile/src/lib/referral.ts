import type { SQLiteDatabase } from "expo-sqlite";
import { inviteUrl, type ReferralInfo } from "@trazagro/shared";
import { getPref, setPref } from "../db/repo";
import { api } from "./api";
import { APP_URL } from "./support";

/**
 * «Invita a un vecino» on this phone: the account's code is kept after each sync, so a PDF made in the corral without
 * signal still says «¿Quieres esto para tu finca? Usa el código …». Without an account there is no code.
 */
export async function cachedReferral(db: SQLiteDatabase): Promise<ReferralInfo | undefined> {
  try { return JSON.parse((await getPref(db, "referral")) ?? "null") ?? undefined; } catch { return undefined; }
}

export async function saveReferral(db: SQLiteDatabase, info: ReferralInfo) {
  await setPref(db, "referral", JSON.stringify(info));
}

export async function refreshReferral(db: SQLiteDatabase, token: string): Promise<ReferralInfo> {
  const info = await api.referral(token);
  await saveReferral(db, info);
  return info;
}

/** The invitation printed in PDFs: the account's code with the download link (undefined without an account). */
export async function pdfInvite(db: SQLiteDatabase): Promise<{ code: string; url: string } | undefined> {
  const r = await cachedReferral(db);
  return r?.code ? { code: r.code, url: inviteUrl(APP_URL, r.code) } : undefined;
}
