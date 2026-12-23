import { Platform } from "react-native";
import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import { qrSvg } from "./pdf";
import { APP_URL } from "./support";
import { fromBase64 } from "./xlsxBrand";

let logo: Promise<string | undefined> | undefined;

/** The TrazAgro logo as a data URL, for PDFs (header and watermark). Loaded once. */
export function logoDataUri(): Promise<string | undefined> {
  logo ??= (async () => {
    try {
      const asset = Asset.fromModule(require("../../assets/logo-trazagro.png"));
      await asset.downloadAsync();
      if (Platform.OS === "web") {
        const blob = await (await fetch(asset.uri)).blob();
        return await new Promise<string>((ok, fail) => {
          const r = new FileReader();
          r.onload = () => ok(String(r.result));
          r.onerror = fail;
          r.readAsDataURL(blob);
        });
      }
      return `data:image/png;base64,${await new File(asset.localUri ?? asset.uri).base64()}`;
    } catch {
      return undefined;
    }
  })();
  return logo;
}

let watermark: Promise<Uint8Array | undefined> | undefined;

/** The faint TrazAgro picture used as the watermark of every Excel sheet. Loaded once. */
export function excelWatermark(): Promise<Uint8Array | undefined> {
  watermark ??= (async () => {
    try {
      const asset = Asset.fromModule(require("../../assets/marca-agua-excel.png"));
      await asset.downloadAsync();
      if (Platform.OS === "web") return new Uint8Array(await (await fetch(asset.uri)).arrayBuffer());
      return fromBase64(await new File(asset.localUri ?? asset.uri).base64());
    } catch {
      return undefined;
    }
  })();
  return watermark;
}

/** QR that opens the page to download TrazAgro (printed at the end of every PDF). */
export function appQr(url: string = APP_URL): Promise<string | undefined> {
  return qrSvg(url).catch(() => undefined);
}

/** A photo as a data URL so it can go inside a PDF (phone photos are files the PDF engine cannot open). */
export async function photoDataUri(uri?: string): Promise<string | undefined> {
  if (!uri) return undefined;
  if (uri.startsWith("data:")) return uri;
  if (Platform.OS === "web") return undefined;
  try {
    return `data:image/jpeg;base64,${await new File(uri).base64()}`;
  } catch {
    return undefined;
  }
}
