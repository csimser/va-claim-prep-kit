import type { Word } from "../engine/match";

export type PdfTextItem = {
  str: string;
  transform: number[];
  width: number;
  height: number;
};

export type TextMeasurer = (text: string, fontSize: number) => number;

// Helvetica advance widths in 1/1000 em, for WinAnsi 32-126. PDF text items
// report one width for the whole string. Splitting that width equally by
// character count drifts on proportional fonts and can leave the first glyph
// of a later word outside the redaction box.
const HELVETICA_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

function itemFontSize(item: PdfTextItem): number {
  const fromTransform = Math.hypot(item.transform[0], item.transform[1]);
  return item.height || fromTransform || 10;
}

export function measureHelvetica(text: string, fontSize: number): number {
  let units = 0;
  for (const char of text) {
    const code = char.charCodeAt(0);
    units += code >= 32 && code <= 126 ? HELVETICA_WIDTHS[code - 32] : 556;
  }
  return (units / 1000) * fontSize;
}

function prefixWidth(
  raw: string,
  index: number,
  fontSize: number,
  itemWidth: number,
  measure: TextMeasurer,
): number {
  if (index <= 0) return 0;
  if (index >= raw.length) return itemWidth;
  const full = measure(raw, fontSize);
  if (!(full > 0) || itemWidth <= 0) {
    return (itemWidth > 0 ? itemWidth / (raw.length || 1) : fontSize * 0.5) * index;
  }
  // Scale measured advances to the PDF item width so the box follows the
  // glyphs even when the embedded font is not Helvetica.
  return (measure(raw.slice(0, index), fontSize) / full) * itemWidth;
}

export function wordsFromTextItems(items: PdfTextItem[], measure: TextMeasurer = measureHelvetica): Word[] {
  const words: Word[] = [];
  for (const item of items) {
    const raw = item.str ?? "";
    if (!raw.trim()) continue;
    const fontSize = itemFontSize(item);
    const x = item.transform[4];
    const baseline = item.transform[5];
    // PDF text sits on the baseline. Glyphs descend below it, and search boxes
    // include that descent. A box that starts at the baseline leaves the bottom
    // of the matched span uncovered.
    const y0 = baseline - fontSize * 0.25;
    const y1 = baseline + fontSize;
    const re = /\S+/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(raw))) {
      const token = match[0];
      const start = match.index;
      const x0 = x + prefixWidth(raw, start, fontSize, item.width, measure);
      const x1 = x + prefixWidth(raw, start + token.length, fontSize, item.width, measure);
      words.push([x0, y0, x1, y1, token]);
    }
  }
  return words;
}

export function pageTextLength(items: PdfTextItem[]): number {
  return items.reduce((n, item) => n + (item.str ? item.str.length : 0), 0);
}
