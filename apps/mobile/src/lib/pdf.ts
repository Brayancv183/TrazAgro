import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { File } from "expo-file-system";
import QRCode from "qrcode";
import { joinPdfs } from "./joinPdfs";

/** A4 in points, the size expo-print uses for the page. */
const A4 = { width: 595, height: 842 };

/** Opens the HTML in a new tab and the browser's print dialog ("Guardar como PDF"). Web only. */
function printOnWeb(html: string): boolean {
  let w = window.open("", "_blank");
  if (!w) {
    // The browser blocks new tabs when preparing the page took a few seconds: print from a hidden frame instead.
    document.getElementById("trazagro-print")?.remove();
    const frame = document.createElement("iframe");
    frame.id = "trazagro-print";
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
    document.body.appendChild(frame);
    w = frame.contentWindow;
    if (!w) return false;
  }
  const win = w;
  win.document.write(html);
  win.document.close();
  win.focus();
  // The attached documents are large pictures: printing before they are ready leaves blank pages.
  setTimeout(() => {
    Promise.all([...win.document.images].map((i) => i.decode().catch(() => undefined))).then(() => win.print());
  }, 400);
  return true;
}

/**
 * Turns an HTML page into a PDF and opens the share menu (WhatsApp, correo, Drive, guardar…).
 * On the web it opens the print dialog, where "Guardar como PDF" downloads it.
 * `attach`: PDF files whose pages go at the end (phone only, see lib/papers.ts).
 */
export async function sharePdf(html: string, title: string, attach: Uint8Array[] = []): Promise<"shared" | "downloaded" | "cancelled"> {
  if (Platform.OS === "web") return printOnWeb(html) ? "downloaded" : "cancelled";
  const { uri } = await Print.printToFileAsync({ html, ...A4 });
  if (attach.length) {
    const file = new File(uri);
    await file.write(await joinPdfs(await file.bytes(), attach));
  }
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
