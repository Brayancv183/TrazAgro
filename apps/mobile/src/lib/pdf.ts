import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import QRCode from "qrcode";

/** A4 in points, the size expo-print uses for the page. */
const A4 = { width: 595, height: 842 };

/** Opens the HTML in a new tab and the browser's print dialog ("Guardar como PDF"). Web only. */
function printOnWeb(html: string): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 400);
  return true;
}

/**
 * Turns an HTML page into a PDF and opens the share menu (WhatsApp, correo, Drive, guardar…).
 * On the web it opens the print dialog, where "Guardar como PDF" downloads it.
 */
export async function sharePdf(html: string, title: string): Promise<"shared" | "downloaded" | "cancelled"> {
  if (Platform.OS === "web") return printOnWeb(html) ? "downloaded" : "cancelled";
  const { uri } = await Print.printToFileAsync({ html, ...A4 });
  if (!(await Sharing.isAvailableAsync())) {
    await Print.printAsync({ uri });
    return "shared";
  }
  await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: title });
  return "shared";
}

/** Sends the page to a printer (or "Guardar como PDF" in the system dialog). */
export async function printHtml(html: string): Promise<void> {
  if (Platform.OS === "web") { printOnWeb(html); return; }
  await Print.printAsync({ html });
}

/** QR code as an inline <svg> string, in the brand's dark green. */
export function qrSvg(value: string): Promise<string> {
  return QRCode.toString(value, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1B5E20", light: "#FFFFFF" } });
}
