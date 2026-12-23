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

/**
 * Forms and reading screens: on the computer they keep a comfortable width instead of stretching a text box across the
 * whole screen. Tables, maps and boards (Inicio, Animales, Costos, Métricas…) use all of it.
 */
const NARROW = [
  "/evento", "/animal/nuevo", "/animal/rapido", "/animal/baja", "/animal/editar", "/animal/compartir", "/finca/", "/fincas", "/cuenta", "/equipo", "/ajustes",
  "/agenda", "/leche", "/reproduccion", "/salud", "/reportes", "/ica", "/tienda", "/suscripcion", "/vetconecta", "/lotes", "/inventario", "/alertas", "/fotos",
];
export const NARROW_WIDTH = 860;
export const isNarrow = (pathname: string) => NARROW.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`)) || /^\/animal\/[^/]+$/.test(pathname);
