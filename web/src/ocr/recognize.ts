import { createWorker, type Worker } from "tesseract.js";
import type { Word } from "../engine/match";

export const OCR_DPI = 300;
export const OCR_MIN_CONF = 30;

export type OcrEngine = {
  recognize: (canvas: HTMLCanvasElement, psm: string) => Promise<Word[]>;
  readText: (canvas: HTMLCanvasElement, psm: string) => Promise<string>;
  terminate: () => Promise<void>;
};

export type OcrAssets = {
  workerPath: string;
  corePath: string;
  langPath?: string;
  workerBlobURL?: boolean;
  cacheMethod?: string;
  gzip?: boolean;
};

export async function createOcrEngine(assetBase: string | OcrAssets = "/tesseract"): Promise<OcrEngine> {
  const assets: OcrAssets =
    typeof assetBase === "string"
      ? {
          workerPath: `${assetBase}/worker.min.js`,
          corePath: `${assetBase}/tesseract-core-simd-lstm.wasm.js`,
          langPath: assetBase,
          workerBlobURL: false,
        }
      : assetBase;
  const worker: Worker = await createWorker("eng", 1, {
    workerPath: assets.workerPath,
    corePath: assets.corePath,
    langPath: assets.langPath,
    gzip: assets.gzip ?? true,
    cacheMethod: assets.cacheMethod,
    workerBlobURL: assets.workerBlobURL ?? false,
  });

  return {
    async recognize(canvas, psm) {
      await worker.setParameters({
        tessedit_pageseg_mode: psm as never,
        user_defined_dpi: String(OCR_DPI),
      });
      const result = await worker.recognize(canvas, {}, { blocks: true, text: true });
      const words: Word[] = [];
      for (const block of result.data.blocks ?? []) {
        for (const paragraph of block.paragraphs ?? []) {
          for (const line of paragraph.lines ?? []) {
            for (const word of line.words ?? []) {
              const text = (word.text || "").trim();
              if (!text) continue;
              if ((word.confidence ?? 0) < OCR_MIN_CONF) continue;
              const box = word.bbox;
              words.push([box.x0, box.y0, box.x1, box.y1, text]);
            }
          }
        }
      }
      return words;
    },
    async readText(canvas, psm) {
      await worker.setParameters({
        tessedit_pageseg_mode: psm as never,
        user_defined_dpi: String(OCR_DPI),
      });
      const result = await worker.recognize(canvas, {}, { text: true });
      return result.data.text ?? "";
    },
    async terminate() {
      await worker.terminate();
    },
  };
}
