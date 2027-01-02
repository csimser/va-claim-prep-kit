import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildTargets, norm } from "../src/engine";
import { FIXTURE_IDENTITY, buildCases } from "../src/fixtures";
import { createNodeCanvas } from "../src/pdf/nodeCanvas";
import {
  extractPageWords,
  loadPdf,
  outputHasTextLayer,
  redactPdfToImages,
} from "../src/pdf/redactPdf";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "test_output");
const fixturePath = join(outDir, "fixture_text.pdf");
const redactedPath = join(outDir, "fixture_text_redacted.pdf");

function ocrPage(pdfPath: string, pageIndex: number): string {
  const png = join(outDir, `ocr_page_${pageIndex}.png`);
  const rendered = spawnSync(
    "python3",
    [
      "-c",
      `
import sys
import pymupdf as fitz
doc = fitz.open(sys.argv[1])
page = doc[int(sys.argv[2])]
pix = page.get_pixmap(dpi=200, colorspace=fitz.csRGB)
pix.save(sys.argv[3])
`,
      pdfPath,
      String(pageIndex),
      png,
    ],
    { encoding: "utf-8" },
  );
  if (rendered.status !== 0) {
    throw new Error(rendered.stderr || rendered.stdout);
  }
  const ocr = spawnSync("tesseract", [png, "stdout", "--psm", "6"], {
    encoding: "utf-8",
  });
  if (ocr.status !== 0) {
    throw new Error(ocr.stderr || ocr.stdout);
  }
  return ocr.stdout;
}

describe("text-layer PDF redaction", () => {
  it("removes every fixture secret and writes image-only pages", async () => {
    mkdirSync(outDir, { recursive: true });
    const built = spawnSync("python3", ["scripts/build_text_fixture.py", fixturePath], {
      cwd: root,
      encoding: "utf-8",
    });
    expect(built.status, built.stderr || built.stdout).toBe(0);

    const input = new Uint8Array(readFileSync(fixturePath));
    const targets = buildTargets(FIXTURE_IDENTITY);
    const result = await redactPdfToImages(
      pdfjs as never,
      input,
      targets,
      createNodeCanvas,
    );
    writeFileSync(redactedPath, result.bytes);

    expect(result.pageCount).toBe(buildCases().length);
    expect(result.textPages).toBe(buildCases().length);
    expect(await outputHasTextLayer(pdfjs as never, result.bytes)).toBe(false);

    const cases = buildCases();
    const misses: string[] = [];
    const leftoverText: string[] = [];
    const doc = await loadPdf(pdfjs as never, result.bytes);
    for (let i = 0; i < cases.length; i++) {
      const page = await doc.getPage(i + 1);
      const extracted = await extractPageWords(page);
      if (extracted.textLength > 0) leftoverText.push(`page ${i + 1}`);
      const ocrText = ocrPage(redactedPath, i);
      const secret = cases[i][3];
      if (norm(secret) && norm(ocrText).includes(norm(secret))) {
        misses.push(`[${cases[i][0]}] ${cases[i][1]} secret still readable`);
      }
    }
    if (doc.destroy) await doc.destroy();

    expect(leftoverText).toEqual([]);
    expect(misses).toEqual([]);
  }, 300000);
});
