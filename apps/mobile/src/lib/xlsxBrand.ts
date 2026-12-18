import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

/**
 * Puts the TrazAgro mark inside an .xlsx made by xlsx-js-style (which can't do pictures):
 * - a faint background picture on every sheet (Excel's watermark: seen behind the cells, not printed);
 * - a printed header and footer with the brand, the document and the page number.
 * Works on the file's XML directly, so it runs the same on the phone and on the web.
 */
export function brandXlsx(base64: string, opts: { watermark?: Uint8Array; header: string; footer: string }): string {
  const files: Record<string, Uint8Array> = unzipSync(fromBase64(base64));
  const sheets = Object.keys(files).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k));
  if (opts.watermark) files["xl/media/marca-agua.png"] = opts.watermark;

  for (const path of sheets) {
    let xml = strFromU8(files[path]!);
    const hf = `<headerFooter><oddHeader>${xmlText(`&L&"Arial,Bold"&12TRAZAGRO&R&"Arial"&9${excelText(opts.header)}`)}</oddHeader>`
      + `<oddFooter>${xmlText(`&L&"Arial"&8${excelText(opts.footer)}&R&"Arial"&8Página &P de &N`)}</oddFooter></headerFooter>`;
    // Order inside <worksheet> matters: headerFooter goes before ignoredErrors / drawing, picture goes after them.
    if (!xml.includes("<pageMargins")) xml = insertBefore(xml, ["<pageSetup", "<headerFooter", "<ignoredErrors", "<drawing", "<legacyDrawing", "</worksheet>"], '<pageMargins left="0.5" right="0.5" top="0.8" bottom="0.7" header="0.3" footer="0.3"/>');
    if (!xml.includes("<headerFooter")) xml = insertBefore(xml, ["<rowBreaks", "<colBreaks", "<ignoredErrors", "<drawing", "<legacyDrawing", "</worksheet>"], hf);
    if (opts.watermark && !xml.includes("<picture")) {
      xml = insertBefore(xml, ["<oleObjects", "<controls", "<tableParts", "<extLst", "</worksheet>"], '<picture r:id="rIdMarcaAgua"/>');
      const relsPath = path.replace("worksheets/", "worksheets/_rels/").replace(/\.xml$/, ".xml.rels");
      const rel = '<Relationship Id="rIdMarcaAgua" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/marca-agua.png"/>';
      const old = files[relsPath] ? strFromU8(files[relsPath]!) : undefined;
      files[relsPath] = strToU8(old
        ? old.replace("</Relationships>", `${rel}</Relationships>`)
        : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel}</Relationships>`);
    }
    files[path] = strToU8(xml);
  }

  if (opts.watermark) {
    const types = strFromU8(files["[Content_Types].xml"]!);
    if (!/Extension="png"/i.test(types)) files["[Content_Types].xml"] = strToU8(types.replace("<Default ", '<Default Extension="png" ContentType="image/png"/><Default '));
  }
  return toBase64(zipSync(files, { level: 6 }));
}

function insertBefore(xml: string, anchors: string[], piece: string) {
  for (const a of anchors) {
    const i = xml.indexOf(a);
    if (i >= 0) return xml.slice(0, i) + piece + xml.slice(i);
  }
  return xml;
}

/** "&" starts a code in Excel headers: a literal one is written "&&". */
const excelText = (t: string) => t.replace(/&/g, "&&");
const xmlText = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
