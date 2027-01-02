import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildTargets } from "../src/engine";
import { FIXTURE_IDENTITY, buildCases } from "../src/fixtures";
import { createNodeCanvas } from "../src/pdf/nodeCanvas";
import { loadPdf, redactPdfToImages } from "../src/pdf/redactPdf";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "test_output");

function renderPng(pdfPath: string, pageIndex: number, pngPath: string): void {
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
      pngPath,
    ],
    { encoding: "utf-8" },
  );
  if (rendered.status !== 0) throw new Error(rendered.stderr || rendered.stdout);
}

function secretGlyphBoxes(pdfPath: string, pageIndex: number, secret: string): Array<[number, number, number, number]> {
  const found = spawnSync(
    "python3",
    [
      "-c",
      `
import sys
import pymupdf as fitz
doc = fitz.open(sys.argv[1])
page = doc[int(sys.argv[2])]
secret = "".join(sys.argv[3].split())
chars = []
raw = page.get_text("rawdict")
for block in raw["blocks"]:
    for line in block.get("lines", []):
        for span in line.get("spans", []):
            chars.extend(span.get("chars", []))
text = "".join(ch["c"] for ch in chars)
compact = []
index = []
for i, ch in enumerate(chars):
    if ch["c"].isspace():
        continue
    compact.append(ch["c"])
    index.append(i)
joined = "".join(compact)
at = joined.find(secret)
if at < 0:
    raise SystemExit(2)
for i in index[at:at + len(secret)]:
    b = chars[i]["bbox"]
    print(f"{b[0]:.2f} {b[1]:.2f} {b[2]:.2f} {b[3]:.2f}")
`,
      pdfPath,
      String(pageIndex),
      secret,
    ],
    { encoding: "utf-8" },
  );
  if (found.status !== 0) return [];
  return found.stdout.trim().split("\n").filter(Boolean).map((line) => {
    const [x0, y0, x1, y1] = line.split(/\s+/).map(Number);
    return [x0, y0, x1, y1] as [number, number, number, number];
  });
}

function uncoveredPixels(pngPath: string, box: [number, number, number, number]): number {
  const checked = spawnSync(
    "python3",
    [
      "-c",
      `
import sys
from PIL import Image
img = Image.open(sys.argv[1]).convert("RGB")
scale = 200 / 72
x0, y0, x1, y1 = [float(v) * scale for v in sys.argv[2:6]]
# JPEG can leave edge pixels near black. Count only clearly readable ink.
pad = 2
left = max(0, int(x0) + pad)
top = max(0, int(y0) + pad)
right = min(img.width, int(x1) - pad)
bottom = min(img.height, int(y1) - pad)
bad = 0
for y in range(top, max(top + 1, bottom)):
    for x in range(left, max(left + 1, right)):
        r, g, b = img.getpixel((x, y))
        if max(r, g, b) > 80:
            bad += 1
print(bad)
`,
      pngPath,
      String(box[0]),
      String(box[1]),
      String(box[2]),
      String(box[3]),
    ],
    { encoding: "utf-8" },
  );
  if (checked.status !== 0) throw new Error(checked.stderr || checked.stdout);
  return Number(checked.stdout.trim());
}

describe("redaction boxes cover the matched span", () => {
  it("covers the layout fixture date, including the leading digit", async () => {
    mkdirSync(outDir, { recursive: true });
    const fixture = join(outDir, "fixture_layout.pdf");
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
    expect(built.status, built.stderr || built.stdout).toBe(0);

    const result = await redactPdfToImages(
      pdfjs as never,
      new Uint8Array(readFileSync(fixture)),
      buildTargets(FIXTURE_IDENTITY),
      createNodeCanvas,
    );
    const redacted = join(outDir, "fixture_layout_redacted.pdf");
    writeFileSync(redacted, result.bytes);
    const boxes = secretGlyphBoxes(fixture, 0, "06/07/1985");
    expect(boxes.length).toBeGreaterThan(0);
    const png = join(outDir, "box_cover_layout.png");
    renderPng(redacted, 0, png);
    const uncovered = boxes.reduce((sum, box) => sum + uncoveredPixels(png, box), 0);
    expect(uncovered).toBe(0);

    const ocr = spawnSync("tesseract", [png, "stdout", "--psm", "6"], { encoding: "utf-8" });
    expect(ocr.stdout).not.toMatch(/Date of Birth:\s*0/);
    const doc = await loadPdf(pdfjs as never, result.bytes);
    if (doc.destroy) await doc.destroy();
  }, 60000);

  it("covers every searchable fixture secret on the text PDF", async () => {
    mkdirSync(outDir, { recursive: true });
    const fixture = join(outDir, "fixture_text.pdf");
    const built = spawnSync("python3", ["scripts/build_text_fixture.py", fixture], {
      cwd: root,
      encoding: "utf-8",
    });
    expect(built.status, built.stderr || built.stdout).toBe(0);
    const result = await redactPdfToImages(
      pdfjs as never,
      new Uint8Array(readFileSync(fixture)),
      buildTargets(FIXTURE_IDENTITY),
      createNodeCanvas,
    );
    const redacted = join(outDir, "fixture_text_boxcover.pdf");
    writeFileSync(redacted, result.bytes);
    const cases = buildCases();
    const leaks: string[] = [];
    for (let i = 0; i < cases.length; i++) {
      const secret = cases[i][3];
      const boxes = secretGlyphBoxes(fixture, i, secret);
      if (!boxes.length) continue;
      const png = join(outDir, `box_cover_${i}.png`);
      renderPng(redacted, i, png);
      const bad = boxes.reduce((sum, box) => sum + uncoveredPixels(png, box), 0);
      if (bad > 0) leaks.push(`page ${i + 1} ${cases[i][1]} left ${bad} uncovered pixels`);
    }
    expect(leaks).toEqual([]);
  }, 300000);
});
