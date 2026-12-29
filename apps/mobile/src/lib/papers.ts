import { Platform } from "react-native";
import { File } from "expo-file-system";
import { animalDocLabel, type FichaPaper } from "@trazagro/shared";
import type { Photo } from "../db/photos";
import { photoDataUri } from "./brand";
import { pdfLib } from "./joinPdfs";
import { isPdf } from "./receipts";

export interface PaperFiles {
  /** For the ficha: each document's name and, when it can be drawn, its pages as pictures. */
  papers: FichaPaper[];
  /** Phone only: PDF documents to add at the end of the ficha's PDF (sharePdf joins them). */
  pdfs: Uint8Array[];
  /** Documents that could not be opened (damaged, or a PDF with a password): the person is told. */
  failed: string[];
}

/** What the person sees when a document stayed out of the PDF. */
export const failedText = (failed: string[]) =>
  failed.length ? `No se pudo adjuntar: ${failed.join(", ")}. El archivo está dañado o tiene clave; envíalo aparte.` : undefined;

/**
 * The documents of an animal (certificado de pureza, registro…) ready to travel inside its ficha. Pictures go as pages
 * of the ficha. PDF files are joined to it on the phone; on the computer, where the ficha leaves through the print
 * window, each of their pages is drawn as a picture.
 */
export async function paperFiles(docs: Photo[]): Promise<PaperFiles> {
  const out: PaperFiles = { papers: [], pdfs: [], failed: [] };
  // Oldest first, the order they were added in.
  for (const d of [...docs].reverse()) {
    const label = [animalDocLabel(d.doc), d.note].filter(Boolean).join(" · ");
    try {
      if (!isPdf(d.uri)) {
        const image = await photoDataUri(d.uri);
        if (!image) throw new Error("sin imagen");
        out.papers.push({ label, images: [image] });
      } else if (Platform.OS === "web") {
        out.papers.push({ label, images: await drawPdf(d.uri) });
      } else {
        const bytes = await new File(d.uri).bytes();
        await pdfLib().PDFDocument.load(bytes); // Throws if it is damaged or has a password.
        out.pdfs.push(bytes);
        out.papers.push({ label });
      }
    } catch {
      out.failed.push(label);
    }
  }
  return out;
}

interface PdfPage { getViewport(o: { scale: number }): { width: number; height: number }; render(o: object): { promise: Promise<void> } }
interface PdfJs { getDocument(o: object): { promise: Promise<{ numPages: number; getPage(n: number): Promise<PdfPage> }>; destroy(): Promise<void> } }

let pdfjs: Promise<PdfJs> | undefined;

/** pdf.js, from the app's own files (public/pdfjs) and only when there is a PDF to draw. */
function loadPdfjs(): Promise<PdfJs> {
  pdfjs ??= new Promise<PdfJs>((ok, fail) => {
    const el = document.createElement("script");
    el.type = "module";
    el.src = "/pdfjs/load.mjs";
    el.onload = () => ok((globalThis as unknown as { trazagroPdfjs: PdfJs }).trazagroPdfjs);
    el.onerror = () => { pdfjs = undefined; fail(new Error("pdf.js")); };
    document.head.appendChild(el);
  });
  return pdfjs;
}

/** Each page of a PDF (data URL) as a picture, about 150 dpi on A4: readable when printed. Web only. */
async function drawPdf(uri: string): Promise<string[]> {
  const lib = await loadPdfjs();
  const bin = atob(uri.replace(/^data:[^,]*,/, ""));
  const task = lib.getDocument({ data: Uint8Array.from(bin, (c) => c.charCodeAt(0)), isEvalSupported: false });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 1240 / page.getViewport({ scale: 1 }).width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
      pages.push(canvas.toDataURL("image/jpeg", 0.85));
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
