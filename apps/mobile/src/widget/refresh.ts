import type { SQLiteDatabase } from "expo-sqlite";

/** Only Android has home-screen widgets (refresh.android.ts). */
export async function refreshWidgets(_db: SQLiteDatabase): Promise<void> {}
