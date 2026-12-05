import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Directory, File, Paths } from "expo-file-system";

/** A file ready to leave the app: an Excel sheet (CSV text) or a PDF made from an HTML page. */
export type OutFile = { name: string; kind: "csv"; text: string } | { name: string; kind: "pdf"; html: string } | { name: string; kind: "xlsx"; base64: string };

const MIME = { csv: "text/csv", pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } as const;

/** Excel opens UTF-8 CSV with accents right only with the BOM. */
const BOM = "﻿";

function webDownload(name: string, text: string) {
  const blob = new Blob([BOM + text], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function webDownloadBase64(name: string, base64: string, mime: string) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function webPrint(html: string): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 400);
  return true;
}

/** Writes the file in the app's cache and returns it (phone only). */
async function toCache(out: OutFile): Promise<File> {
  if (out.kind === "pdf") {
    const { uri } = await Print.printToFileAsync({ html: out.html, width: 595, height: 842 });
    const pdf = new File(uri);
    const named = new File(Paths.cache, out.name);
    if (named.exists) named.delete();
    await pdf.move(named);
    return named;
  }
  const f = new File(Paths.cache, out.name);
  f.create({ overwrite: true });
  if (out.kind === "xlsx") await f.write(out.base64, { encoding: "base64" });
  else await f.write(BOM + out.text);
  return f;
}

/** "Compartir": opens the share menu (WhatsApp, correo, Drive…) with the file. On a computer it downloads it. */
export async function shareFile(out: OutFile, title: string): Promise<"shared" | "downloaded" | "cancelled"> {
  if (Platform.OS === "web") {
    if (out.kind === "pdf") return webPrint(out.html) ? "downloaded" : "cancelled";
    if (out.kind === "xlsx") { webDownloadBase64(out.name, out.base64, MIME.xlsx); return "downloaded"; }
    webDownload(out.name, out.text);
    return "downloaded";
  }
  const f = await toCache(out);
  await Sharing.shareAsync(f.uri, { mimeType: MIME[out.kind], dialogTitle: title, UTI: out.kind === "pdf" ? "com.adobe.pdf" : out.kind === "xlsx" ? "org.openxmlformats.spreadsheetml.sheet" : "public.comma-separated-values-text" });
  return "shared";
}

/**
 * "Descargar": keeps a copy on the phone. On Android the person picks the folder (Descargas, por ejemplo);
 * on iPhone the share menu offers "Guardar en Archivos". On a computer it downloads (PDF: "Guardar como PDF").
 */
export async function saveFile(out: OutFile, title: string): Promise<"downloaded" | "shared" | "cancelled"> {
  if (Platform.OS === "web") return (await shareFile(out, title)) === "cancelled" ? "cancelled" : "downloaded";
  if (Platform.OS === "android") {
    let dir: Directory;
    try {
      dir = await Directory.pickDirectoryAsync();
    } catch {
      return "cancelled";
    }
    const src = await toCache(out);
    const dest = dir.createFile(out.name, MIME[out.kind]);
    if (out.kind === "pdf") await dest.write(await src.base64(), { encoding: "base64" });
    else if (out.kind === "xlsx") await dest.write(out.base64, { encoding: "base64" });
    else await dest.write(BOM + out.text);
    return "downloaded";
  }
  return shareFile(out, title);
}
