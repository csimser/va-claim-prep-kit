import type { Word } from "../engine/match";

export type PdfTextItem = {
  str: string;
  transform: number[];
  width: number;
  height: number;
};

function itemFontSize(item: PdfTextItem): number {
  const fromTransform = Math.hypot(item.transform[0], item.transform[1]);
  return item.height || fromTransform || 10;
}

export function wordsFromTextItems(items: PdfTextItem[]): Word[] {
  const words: Word[] = [];
  for (const item of items) {
    const raw = item.str ?? "";
    if (!raw.trim()) continue;
    const fontSize = itemFontSize(item);
    const x = item.transform[4];
    const baseline = item.transform[5];
    const y0 = baseline;
    const y1 = baseline + fontSize;
    const totalChars = raw.length || 1;
    const scale = item.width > 0 ? item.width / totalChars : fontSize * 0.5;
    const re = /\S+/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(raw))) {
      const token = match[0];
      const start = match.index;
      const x0 = x + start * scale;
      const x1 = x + (start + token.length) * scale;
      words.push([x0, y0, x1, y1, token]);
    }
  }
  return words;
}

export function pageTextLength(items: PdfTextItem[]): number {
  return items.reduce((n, item) => n + (item.str ? item.str.length : 0), 0);
}
