/* eslint-disable @typescript-eslint/no-require-imports -- the library fails to load where the native part is missing (native.ts) */
import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import type { WidgetTaskHandlerProps } from "react-native-android-widget";
import { readWidget, runWidgetAction, type WidgetState } from "./data";
import { hasWidgets } from "./native";

/** The app's own database: expo-sqlite shares one connection per file, so it is opened once here and never closed. */
let database: Promise<SQLiteDatabase> | undefined;
const openDb = () => (database ??= openDatabaseAsync("trazagro.db").catch((e) => { database = undefined; throw e; }));

/** One tap at a time: two quick «+5» must add ten liters. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => undefined);
  return run;
}

async function handler({ widgetInfo, widgetAction, clickAction, clickActionData, renderWidget }: WidgetTaskHandlerProps) {
  if (widgetAction === "WIDGET_DELETED") return;
  const { drawWidget } = require("./HomeWidgets") as typeof import("./HomeWidgets");
  let state: WidgetState;
  try {
    state = await inTurn(async () => {
      const db = await openDb();
      if (widgetAction === "WIDGET_CLICK") await runWidgetAction(db, clickAction, clickActionData);
      return readWidget(db);
    });
  } catch {
    state = { ok: false, text: "Abre TrazAgro para ver tus tareas" };
  }
  renderWidget(drawWidget(widgetInfo.widgetName, state, widgetInfo));
  // The other widgets show the same tasks and the same farm.
  if (widgetAction === "WIDGET_CLICK" && state.ok) {
    const { drawAll } = require("./refresh") as typeof import("./refresh.android");
    await drawAll(state, widgetInfo.widgetId);
  }
}

if (hasWidgets) {
  const { registerWidgetTaskHandler } = require("react-native-android-widget") as typeof import("react-native-android-widget");
  registerWidgetTaskHandler(handler);
}
