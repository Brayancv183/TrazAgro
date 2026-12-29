import { Platform, useWindowDimensions } from "react-native";

/** From this width the web version switches to the computer layout (side menu, sign-in required). */
export const DESKTOP_MIN = 960;

/** Width of the side menu on the computer. */
export const SIDEBAR_WIDTH = 264;

/** True only in a browser window at least DESKTOP_MIN wide. Phones (and the narrow web preview) keep the phone layout. */
export function useDesktop() {
  const { width } = useWindowDimensions();
  return Platform.OS === "web" && width >= DESKTOP_MIN;
}

/** Screens shown full-page on the computer, without the side menu or the sign-in check. */
export const NO_SHELL = ["/ingresar", "/bienvenida"];
