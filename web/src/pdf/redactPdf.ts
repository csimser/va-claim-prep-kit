import { PDFDocument } from "pdf-lib";
import { scanWords, type Hit, type Word } from "../engine/match";
import type { Targets } from "../engine/targets";
import { preprocessCanvas } from "../ocr/preprocess";
import { OCR_DPI, type OcrEngine } from "../ocr/recognize";
import type { CanvasFactory } from "./canvas";
import { pageTextLength, wordsFromTextItems, type PdfTextItem } from "./extract";

export const FLATTEN_DPI = 200;
export const FLATTEN_JPEG_QUALITY = 0.8;
export const BOX_PADDING_PT = 1.5;
export const TEXT_PAGE_MIN_CHARS = 100;

export type PdfJsModule = {
  getDocument: (src: Record<string, unknown>) => { promise: Promise<PdfDocument> };
};

export type PdfDocument = {
  numPages: number;
  getPage: (n: number) => Promise<PdfPage>;
  destroy?: () => Promise<void>;
};

export type PdfPage = {
  getViewport: (opts: { scale: number }) => {
    width: number;
    height: number;
    convertToViewportPoint: (x: number, y: number) => number[];
  };
  getTextContent: () => Promise<{ items: Array<PdfTextItem & { str?: string }> }>;
  render: (opts: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
    canvas?: unknown;
  }) => { promise: Promise<void> };
};

export type ManualBox = { x: number; y: number; w: number; h: number };

export type PagePlan = {
  hits: Hit[];
  ocr: boolean;
};

export type RedactResult = {
  bytes: Uint8Array;
  pageCount: number;
  hits: number;
  textPages: number;
  emptyTextPages: number;
  pages: PagePlan[];
};

function viewportRect(
  page: PdfPage,
  scale: number,
  box: [number, number, number, number],
): [number, number, number, number] {
  const viewport = page.getViewport({ scale });
  const p0 = viewport.convertToViewportPoint(
    box[0] - BOX_PADDING_PT,
    box[1] - BOX_PADDING_PT,
  );
  const p1 = viewport.convertToViewportPoint(
    box[2] + BOX_PADDING_PT,
    box[3] + BOX_PADDING_PT,
  );
  const x0 = Math.min(p0[0], p1[0]);
  const y0 = Math.min(p0[1], p1[1]);
  const x1 = Math.max(p0[0], p1[0]);
  const y1 = Math.max(p0[1], p1[1]);
  return [x0, y0, x1, y1];
}

function copyBytes(data: Uint8Array): Uint8Array {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy;
}

export async function loadPdf(pdfjs: PdfJsModule, data: Uint8Array): Promise<PdfDocument> {
  return pdfjs.getDocument({
    data: copyBytes(data),
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
  }).promise;
}

export async function extractPageWords(page: PdfPage) {
  const content = await page.getTextContent();
  const items = content.items.filter((item) => typeof item.str === "string") as PdfTextItem[];
  return {
    items,
    words: wordsFromTextItems(items),
    textLength: pageTextLength(items),
  };
}

function scalePixelBox(
  box: [number, number, number, number],
  fromDpi: number,
  toDpi: number,
): [number, number, number, number] {
  const scale = toDpi / fromDpi;
  const pad = BOX_PADDING_PT * (toDpi / 72);
  return [
    box[0] * scale - pad,
    box[1] * scale - pad,
    box[2] * scale + pad,
    box[3] * scale + pad,
  ];
}

async function ocrPageHits(
  page: PdfPage,
  targets: Targets,
  createCanvas: CanvasFactory,
  ocr: OcrEngine,
): Promise<Hit[]> {
  const viewport = page.getViewport({ scale: OCR_DPI / 72 });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas: canvas.canvas }).promise;

  const rawCanvas = canvas.canvas as HTMLCanvasElement;
  const prepped = preprocessCanvas(rawCanvas);
  const passes: Array<[HTMLCanvasElement, string]> = [
    [prepped, "3"],
    [rawCanvas, "3"],
  ];
  const hits: Hit[] = [];
  for (const [image, psm] of passes) {
    const words: Word[] = await ocr.recognize(image, psm);
    hits.push(...scanWords(words, targets));
  }
  return hits;
}

export async function redactPdfToImages(
  pdfjs: PdfJsModule,
  data: Uint8Array,
  targets: Targets,
  createCanvas: CanvasFactory,
  ocr?: OcrEngine,
  onProgress?: (page: number, total: number) => void,
): Promise<RedactResult> {
  const src = await loadPdf(pdfjs, data);
  const out = await PDFDocument.create();
  const scale = FLATTEN_DPI / 72;
  let hits = 0;
  let textPages = 0;
  let emptyTextPages = 0;
  const pages: PagePlan[] = [];

  for (let i = 1; i <= src.numPages; i++) {
    onProgress?.(i, src.numPages);
    const page = await src.getPage(i);
    const extracted = await extractPageWords(page);
    if (extracted.textLength === 0) emptyTextPages += 1;
    else textPages += 1;

    const scanned = extracted.textLength < TEXT_PAGE_MIN_CHARS;
    let pageHits: Hit[] = [];
    let ocrHits = false;
    if (scanned) {
      if (!ocr) throw new Error("scanned page needs an OCR engine");
      pageHits = await ocrPageHits(page, targets, createCanvas, ocr);
      ocrHits = true;
    } else {
      pageHits = scanWords(extracted.words, targets);
    }
    hits += pageHits.length;
    pages.push({ hits: pageHits, ocr: ocrHits });

    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas: canvas.canvas }).promise;

    ctx.fillStyle = "#000000";
    for (const [box] of pageHits) {
      const rect = ocrHits
        ? scalePixelBox(box, OCR_DPI, FLATTEN_DPI)
        : viewportRect(page, scale, box);
      const [x0, y0, x1, y1] = rect;
      ctx.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    }

    const jpeg = await canvas.toJpeg(FLATTEN_JPEG_QUALITY);
    const image = await out.embedJpg(jpeg);
    const pdfPage = out.addPage([
      page.getViewport({ scale: 1 }).width,
      page.getViewport({ scale: 1 }).height,
    ]);
    pdfPage.drawImage(image, {
      x: 0,
      y: 0,
      width: pdfPage.getWidth(),
      height: pdfPage.getHeight(),
    });
  }

  if (src.destroy) await src.destroy();
  const bytes = copyBytes(await out.save());
  return {
    bytes,
    pageCount: src.numPages,
    hits,
    textPages,
    emptyTextPages,
    pages,
  };
}

export async function rebuildRedactedPdf(
  pdfjs: PdfJsModule,
  data: Uint8Array,
  pages: PagePlan[],
  manual: ManualBox[][],
  createCanvas: CanvasFactory,
): Promise<Uint8Array> {
  const src = await loadPdf(pdfjs, data);
  const out = await PDFDocument.create();
  const scale = FLATTEN_DPI / 72;

  for (let i = 1; i <= src.numPages; i++) {
    const page = await src.getPage(i);
    const plan = pages[i - 1] ?? { hits: [], ocr: false };
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas: canvas.canvas }).promise;

    ctx.fillStyle = "#000000";
    for (const [box] of plan.hits) {
      const rect = plan.ocr
        ? scalePixelBox(box, OCR_DPI, FLATTEN_DPI)
        : viewportRect(page, scale, box);
      const [x0, y0, x1, y1] = rect;
      ctx.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    }
    for (const box of manual[i - 1] ?? []) {
      ctx.fillRect(
        box.x * canvas.width,
        box.y * canvas.height,
        Math.max(1, box.w * canvas.width),
        Math.max(1, box.h * canvas.height),
      );
    }

    const jpeg = await canvas.toJpeg(FLATTEN_JPEG_QUALITY);
    const image = await out.embedJpg(jpeg);
    const pdfPage = out.addPage([
      page.getViewport({ scale: 1 }).width,
      page.getViewport({ scale: 1 }).height,
    ]);
    pdfPage.drawImage(image, {
      x: 0,
      y: 0,
      width: pdfPage.getWidth(),
      height: pdfPage.getHeight(),
    });
  }

  if (src.destroy) await src.destroy();
  return copyBytes(await out.save());
}

export async function outputHasTextLayer(
  pdfjs: PdfJsModule,
  data: Uint8Array,
): Promise<boolean> {
  const doc = await loadPdf(pdfjs, data);
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const extracted = await extractPageWords(page);
    if (extracted.textLength > 0) {
      if (doc.destroy) await doc.destroy();
      return true;
    }
  }
  if (doc.destroy) await doc.destroy();
  return false;
}
