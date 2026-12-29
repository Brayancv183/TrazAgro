/** Wire format shared by the app and the server for offline sync. See docs/MODELO_DATOS.md. */

export const SYNC_TABLES = ["farms", "lots", "animals", "products", "stock", "events", "movements", "milk", "notes"] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

/** Tables whose records say who wrote them (`createdBy`). The server sets it: a phone can't sign for someone else. */
export const SIGNED_TABLES: readonly SyncTable[] = ["stock", "events", "movements", "milk", "notes"];

/**
 * What this version of the app understands. Sent when pulling: a phone with an older app never receives a table it
 * doesn't have (it would stop its sync).
 */
export const SYNC_VERSION = 2;
/** Tables that need at least that version. */
export const TABLES_SINCE_V2: readonly SyncTable[] = ["notes"];

export interface SyncChange {
  table: SyncTable;
  id: string;
  /** The full record in camelCase, as in domain.ts. Must carry `farmId` except for farms. */
  payload: Record<string, unknown>;
}

export interface PushRequest {
  changes: SyncChange[];
}

export interface PushResponse {
  /** Changes stored or already present (safe to drop from the outbox). */
  accepted: string[];
  /** Changes the server refused, with the reason; they stay in the outbox for a person to look at. */
  rejected: { id: string; reason: string }[];
  /**
   * Changes that arrived after someone else had already saved a newer version of the same record (two phones edited
   * it without signal). The newer copy stays; the server sends it back so the phone can show the person what happened.
   */
  conflicts?: { table: SyncTable; id: string; server: Record<string, unknown>; mine: Record<string, unknown> }[];
}

export interface PullResponse {
  changes: SyncChange[];
  /** Pass back as `since` on the next pull. */
  cursor: number;
  /** True when there are more changes after this page. */
  more: boolean;
}

export interface OtpRequestResponse {
  ok: true;
  /** Only in development, when no SMS provider is configured. */
  devCode?: string;
}

export interface SessionUser {
  id: string;
  phone: string;
  fullName?: string;
}

export interface OtpVerifyResponse {
  token: string;
  user: SessionUser;
}

/**
 * Last-write-wins for every table; corrections and deletions (`deleted`, a tombstone) carry a new `updatedAt`.
 * The incoming copy replaces the stored one only when it is strictly newer.
 */
export function isNewer(incoming: Record<string, unknown>, stored: Record<string, unknown> | undefined): boolean {
  if (!stored) return true;
  const a = String(incoming.updatedAt ?? incoming.createdAt ?? "");
  const b = String(stored.updatedAt ?? stored.createdAt ?? "");
  // Lots and products carry no save time: the last change to arrive wins (before, their edits were never stored).
  if (!a && !b) return true;
  return a > b;
}

/** Save time for a correction: now, but always after the copy it replaces (another phone's clock may run ahead). */
export function newerStamp(prev?: { updatedAt?: string; createdAt?: string }, now = new Date().toISOString()): string {
  const last = prev?.updatedAt ?? prev?.createdAt;
  return last && last >= now ? new Date(new Date(last).getTime() + 1).toISOString() : now;
}
