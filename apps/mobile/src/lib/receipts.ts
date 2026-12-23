import { Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import { Directory, File, Paths } from "expo-file-system";
import { randomUUID } from "expo-crypto";

/**
 * Receipts of Costos can also be a PDF (a factura electrónica, a bank voucher). They are kept and backed up like a
 * receipt photo, so a movement still has one receipt: a photo or a PDF.
 */

/** Largest PDF accepted: the server takes about 3,5 MB per file (the same limit as photos). */
export const MAX_PDF_BYTES = 3_500_000;

export const isPdf = (uri?: string) => !!uri && (uri.startsWith("data:application/pdf") || /\.pdf$/i.test(uri));

export type PdfPick = { uri: string } | { error: string } | undefined;

/** Picks a PDF from the phone (Descargas, Drive, WhatsApp…) and keeps a copy of it in the app. Undefined if cancelled. */
export async function pickReceiptPdf(): Promise<PdfPick> {
  const r = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true, multiple: false, base64: false });
  if (r.canceled || !r.assets?.[0]) return undefined;
  const a = r.assets[0];
  if (a.size && a.size > MAX_PDF_BYTES) return { error: "Ese PDF pesa más de 3,5 MB. Envía uno más liviano o tómale una foto al recibo." };
  if (a.mimeType && a.mimeType !== "application/pdf") return { error: "Ese archivo no es un PDF." };
  try {
    if (Platform.OS === "web") {
      // The browser's file is gone with the tab: keep it as a data URL, like web photos.
      const blob = a.file ?? (await (await fetch(a.uri)).blob());
      const url = await new Promise<string>((ok, fail) => {
        const fr = new FileReader();
        fr.onload = () => ok(String(fr.result));
        fr.onerror = fail;
        fr.readAsDataURL(blob);
      });
      return { uri: url.replace(/^data:[^;]*;/, "data:application/pdf;") };
    }
    // The cache can be emptied by the phone: copy it where the app keeps its files.
    const dir = new Directory(Paths.document, "recibos");
    if (!dir.exists) dir.create({ intermediates: true });
    const dest = new File(dir, `${randomUUID()}.pdf`);
    new File(a.uri).copy(dest);
    return { uri: dest.uri };
  } catch {
    return { error: "No se pudo guardar el PDF. Intenta de nuevo." };
  }
}

/** Opens a receipt PDF: on the phone with the PDF viewer the person picks (or to send it); on the web in a new tab. */
export async function openReceipt(uri: string): Promise<boolean> {
  try {
    if (Platform.OS === "web") {
      const bin = atob(uri.replace(/^data:[^,]*,/, ""));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      window.open(URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })), "_blank");
      return true;
    }
    if (!(await Sharing.isAvailableAsync())) return false;
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Abrir el recibo" });
    return true;
  } catch {
    return false;
  }
}
