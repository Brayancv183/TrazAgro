import { NativeModules, TurboModuleRegistry } from "react-native";

/** Expo Go and APKs from before the widgets don't have the native part: there nothing of the library is loaded. */
export const hasWidgets = !!(TurboModuleRegistry.get("AndroidWidget") ?? NativeModules.AndroidWidget);
