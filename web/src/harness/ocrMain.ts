import * as pdfjs from "pdfjs-dist";
import { buildTargets } from "../engine";
import { FIXTURE_IDENTITY } from "../fixtures";
import { createOcrEngine } from "../ocr/recognize";
import { createBrowserCanvas } from "../pdf/browserCanvas";
import { outputHasTextLayer, redactPdfToImages } from "../pdf/redactPdf";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

type HarnessResult = {
  ok: boolean;
  error?: string;
  pageCount?: number;
  hits?: number;
  hasTextLayer?: boolean;
  pdfBase64?: string;
  tesseractJs?: string;
};

declare global {
  interface Window {
    runOcrFixture: (url: string) => Promise<HarnessResult>;
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

window.runOcrFixture = async (url: string) => {
  const status = document.getElementById("status");
  try {
    if (status) status.textContent = "loading";
    const parsed = new URL(url, window.location.href);
    if (parsed.origin !== window.location.origin || !parsed.pathname.startsWith("/fixtures/")) {
      throw new Error("fixture path required");
    }
    const response = await fetch(parsed.pathname);
    const data = new Uint8Array(await response.arrayBuffer());
    const ocr = await createOcrEngine("/tesseract");
    if (status) status.textContent = "ocr";
    console.log("ocr start");
    const result = await redactPdfToImages(
      pdfjs as never,
      data,
      buildTargets(FIXTURE_IDENTITY),
      createBrowserCanvas,
      ocr,
    );
    await ocr.terminate();
    const hasTextLayer = await outputHasTextLayer(pdfjs as never, result.bytes);
    if (status) status.textContent = "done";
    return {
      ok: true,
      pageCount: result.pageCount,
      hits: result.hits,
      hasTextLayer,
      pdfBase64: toBase64(result.bytes),
      tesseractJs: "7.0.0",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (status) status.textContent = message;
    return { ok: false, error: message };
  }
};
