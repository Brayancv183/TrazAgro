import { AppState } from "react-native";
import * as Network from "expo-network";
import type { SQLiteDatabase } from "expo-sqlite";
import { api, ApiError } from "../lib/api";
import { clearSession, loadSession, saveSession, type Session } from "../lib/session";
import { getPref, setOutboxListener, setPref } from "../db/core";
import { runSync, type SyncResult } from "./engine";

/**
 * Automatic backup: syncs when the app comes back to the screen, a few seconds after something is saved (several
 * quick saves go in one trip) and when the signal returns. No timer: nothing runs while the phone is idle.
 * Every good sync also renews the session, so someone who uses the app never has to enter a code again.
 */

export type AutoSync =
  | { kind: "ok"; result: SyncResult }
  | { kind: "offline" }
  /** The session ran out (6 months without syncing): the data stays on the phone; entering again resumes the backup. */
  | { kind: "expired" }
  | { kind: "none" };

/** Wait after a save before syncing, so a burst of records goes up together. */
const AFTER_SAVE_MS = 4000;
/** Renew the session at most once a day. */
const RENEW_EVERY_MS = 20 * 3600_000;
/** Pref holding the phone of a session that expired (cleared when entering again). */
export const EXPIRED_PREF = "session_expired";

const listeners = new Set<(s: AutoSync) => void>();

/** Hear about every automatic or manual sync (Inicio uses it to refresh its numbers and the backup chip). */
export function onAutoSync(fn: (s: AutoSync) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

function emit(s: AutoSync) {
  listeners.forEach((fn) => fn(s));
  return s;
}

async function renew(session: Session) {
  if (session.renewedAt && Date.now() - new Date(session.renewedAt).getTime() < RENEW_EVERY_MS) return;
  try {
    const { token } = await api.refresh(session.token);
    await saveSession({ ...session, token, renewedAt: new Date().toISOString() });
  } catch { /* next sync tries again */ }
}

/** Syncs now with the saved session. Never throws: the result says what happened. */
export async function syncNow(db: SQLiteDatabase): Promise<AutoSync> {
  const session = await loadSession();
  if (!session) return emit({ kind: (await getPref(db, EXPIRED_PREF)) ? "expired" : "none" });
  try {
    const result = await runSync(db, session.token);
    await renew(session);
    return emit({ kind: "ok", result });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      // Keep everything on the phone; only the backup waits until they enter again.
      await setPref(db, EXPIRED_PREF, session.user.phone);
      await clearSession();
      return emit({ kind: "expired" });
    }
    return emit({ kind: "offline" });
  }
}

/** Starts the automatic triggers once (root layout). Returns the cleanup. */
export function startAutoSync(db: SQLiteDatabase): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = undefined; syncNow(db).catch(() => undefined); }, ms);
  };

  setOutboxListener(() => later(AFTER_SAVE_MS));

  const app = AppState.addEventListener("change", (state) => { if (state === "active") later(500); });

  let online: boolean | undefined;
  const net = Network.addNetworkStateListener((s) => {
    const now = !!(s.isInternetReachable ?? s.isConnected);
    if (now && online === false) later(1500); // the signal came back: upload what waited
    online = now;
  });
  Network.getNetworkStateAsync().then((s) => { online ??= !!(s.isInternetReachable ?? s.isConnected); }).catch(() => undefined);

  return () => {
    if (timer) clearTimeout(timer);
    setOutboxListener(undefined);
    app.remove();
    net.remove();
  };
}
