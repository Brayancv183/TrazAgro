/* eslint-disable @typescript-eslint/no-require-imports -- the library fails to load where the native part is missing (native.ts) */
import type { SQLiteDatabase } from "expo-sqlite";
import { readWidget, type WidgetState } from "./data";
import { hasWidgets } from "./native";

/** Draws the widgets the person has on the home screen, except the one that was just drawn. */
export async function drawAll(state: WidgetState, except?: number): Promise<void> {
  const { getWidgetInfo, requestWidgetUpdateById } = require("react-native-android-widget") as typeof import("react-native-android-widget");
  const { WIDGETS, drawWidget } = require("./HomeWidgets") as typeof import("./HomeWidgets");
  for (const widgetName of Object.values(WIDGETS)) {
    for (const info of await getWidgetInfo(widgetName)) {
      if (info.widgetId !== except) await requestWidgetUpdateById({ widgetName, widgetId: info.widgetId, renderWidget: () => drawWidget(widgetName, state, info) });
    }
  }
}

/** After saving, syncing or leaving the app: the widgets show what the app has. */
export async function refreshWidgets(db: SQLiteDatabase): Promise<void> {
  if (hasWidgets) await drawAll(await readWidget(db));
}
