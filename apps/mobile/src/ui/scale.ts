import { useWindowDimensions } from "react-native";

/**
 * Text and controls are designed for a 390 px wide phone (the mockups). Two things can break that layout:
 *  - a narrower phone (320–360 px): big titles wrap mid-word and rows of buttons stick out;
 *  - the phone's own "font size" setting (Android/iOS accessibility), which can make text 1.3–2× bigger.
 * `useScale` shrinks text a little on narrow phones and lets the system setting grow it only up to
 * MAX_FONT_SCALE, so the text stays readable for everyone without breaking cards, buttons or the tab bar.
 */
export const DESIGN_WIDTH = 390;
/** Narrowest phones still get at least 84 % of the design size (never below ~11 px for the smallest labels). */
const MIN_WIDTH_FACTOR = 0.84;
/** How far the phone's font-size setting may grow the text. */
export const MAX_FONT_SCALE = 1.2;

export function widthFactor(width: number) {
  return Math.min(1, Math.max(MIN_WIDTH_FACTOR, width / DESIGN_WIDTH));
}

/** The phone's font-size setting, capped. On web it can be forced with `window.__TRAZ_FONT_SCALE` (e2e tests). */
export function fontFactor(systemFontScale: number) {
  const forced = typeof window !== "undefined" ? (window as { __TRAZ_FONT_SCALE?: number }).__TRAZ_FONT_SCALE : undefined;
  return Math.min(MAX_FONT_SCALE, Math.max(1, forced ?? systemFontScale ?? 1));
}

export function useScale() {
  const { width, fontScale } = useWindowDimensions();
  const w = widthFactor(width);
  const f = fontFactor(fontScale);
  return {
    width,
    /** Factor for font sizes and line heights. */
    text: w * f,
    /** Factor for fixed-size boxes (rings, illustrations) that must fit the screen width. */
    box: w,
    /** True on phones narrower than the design once the font setting is applied (e.g. 360 px with big text). */
    narrow: width / f < 370,
  };
}
