/**
 * pdf-lib, loaded only when there is a PDF to join. The self-contained file: Metro can't resolve the tslib of the other
 * one, and the app would not even open.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const pdfLib = () => require("pdf-lib/dist/pdf-lib.min.js") as typeof import("pdf-lib");

/** Adds the pages of `pdfs` at the end of a PDF. */
export async function joinPdfs(base: Uint8Array, pdfs: Uint8Array[]): Promise<Uint8Array> {
  const { PDFDocument } = pdfLib();
  const doc = await PDFDocument.load(base);
  for (const bytes of pdfs) {
    const src = await PDFDocument.load(bytes);
    for (const p of await doc.copyPages(src, src.getPageIndices())) doc.addPage(p);
  }
  return doc.save();
}
