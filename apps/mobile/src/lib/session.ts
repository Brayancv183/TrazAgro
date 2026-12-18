import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import type { SessionUser } from "@trazagro/shared";

const KEY = "trazagro.session";

export interface Session {
  token: string;
  user: SessionUser;
  /** Last time the server renewed the session (sync/auto.ts); it expires after 6 months without renewing. */
  renewedAt?: string;
}

// SecureStore (Keychain / Keystore) on phones; it has no web version, so the web preview uses localStorage.
const store = Platform.OS === "web"
  ? {
      get: async () => globalThis.localStorage?.getItem(KEY) ?? null,
      set: async (v: string) => globalThis.localStorage?.setItem(KEY, v),
      del: async () => globalThis.localStorage?.removeItem(KEY),
    }
  : {
      get: () => SecureStore.getItemAsync(KEY),
      set: (v: string) => SecureStore.setItemAsync(KEY, v),
      del: () => SecureStore.deleteItemAsync(KEY),
    };

export async function loadSession(): Promise<Session | null> {
  try {
    const raw = await store.get();
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

// Screens that depend on being signed in (the computer layout) are told when the session is saved or cleared.
const listeners = new Set<() => void>();
export function onSessionChange(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
const changed = () => listeners.forEach((fn) => fn());

export const saveSession = async (s: Session) => { await store.set(JSON.stringify(s)); changed(); };
export const clearSession = async () => { await store.del(); changed(); };
