// pdf.js 4.10.38 (legacy build), Apache-2.0. Only the web version loads it, to put an animal's PDF documents inside its
// ficha (src/lib/papers.ts). Served as plain files because Metro can't bundle its worker.
import * as pdfjs from "./pdf.min.mjs";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("./pdf.worker.min.mjs", import.meta.url).href;
globalThis.trazagroPdfjs = pdfjs;
