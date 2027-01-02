import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { wordsFromTextItems, type PdfTextItem } from "../src/pdf/extract";
import { loadPdf } from "../src/pdf/redactPdf";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "test_output");
const fixture = join(outDir, "fixture_layout.pdf");

function buildLayoutFixture(): void {
  mkdirSync(outDir, { recursive: true });
  const built = spawnSync(
    "python3",
    [
      "-c",
      `
import sys
import pymupdf as fitz
doc = fitz.open()
page = doc.new_page(width=612, height=792)
page.insert_text((54, 72), "CASE 001  [DOB]  MM/DD/YYYY", fontsize=10)
page.insert_text((54, 110), "Metformin 500 mg PO BID. Lisinopril 10 mg daily. Ibuprofen 800 mg PRN.", fontsize=10)
page.insert_text((54, 150), "Date of Birth: 06/07/1985", fontsize=12)
page.insert_text((54, 190), "Follow up in 6 weeks. Return precautions discussed and understood.", fontsize=10)
doc.save(sys.argv[1])
`,
      fixture,
    ],
    { encoding: "utf-8" },
  );
  if (built.status !== 0) throw new Error(built.stderr || built.stdout);
}

describe("text item word bounds", () => {
  it("starts the date box on the first digit, not one character late", async () => {
    buildLayoutFixture();
    const data = new Uint8Array(readFileSync(fixture));
    const doc = await loadPdf(pdfjs as never, data);
    const page = await doc.getPage(1);
    const content = await page.getTextContent();
    const items = content.items.filter((item) => "str" in item && item.str) as PdfTextItem[];
    const words = wordsFromTextItems(items);
    const date = words.find((word) => word[4] === "06/07/1985");
    expect(date).toBeTruthy();
    // Glyph box from the fixture: the leading 0 starts at x=127.37.
    // Equal character widths put the box near x=134, one digit late.
    expect(date![0]).toBeLessThan(130);
    expect(date![0]).toBeGreaterThan(124);
    expect(date![2]).toBeGreaterThan(185);

    const equal = wordsFromTextItems(items, (text, fontSize) => text.length * fontSize);
    const late = equal.find((word) => word[4] === "06/07/1985");
    expect(late![0]).toBeGreaterThan(132);
    if (doc.destroy) await doc.destroy();
  });
});
