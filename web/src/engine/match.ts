import {
  FUZZY_ENABLED,
  FUZZY_MAX_WINDOW,
  MAX_WINDOW,
} from "./constants";
import { digitsOf, norm, normCs } from "./normalize";
import { EMAIL_PATTERN, GENERIC_PATTERNS } from "./patterns";
import { Targets } from "./targets";

export type Word = [number, number, number, number, string];
export type Hit = [[number, number, number, number], string, string];

export function isCompositeLabel(label: string): boolean {
  return label.endsWith("+fmp") || label.startsWith("addr-combined");
}

export function matchGeneric(window: Word[], joinedRaw: string): string | null {
  const bounds: Array<[number, number]> = [];
  let pos = 0;
  for (const w of window) {
    bounds.push([pos, pos + w[4].length]);
    pos += w[4].length;
  }
  const firstEnd = bounds[0][1];
  const lastStart = bounds[bounds.length - 1][0];
  const single = window.length === 1;

  for (const [pat, name, singleOnly] of GENERIC_PATTERNS) {
    if (singleOnly && !single) continue;
    pat.lastIndex = 0;
    for (const m of joinedRaw.matchAll(pat)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      if (start < firstEnd && end > lastStart) return name;
    }
  }
  return null;
}

export function scanWords(words: Word[], targets: Targets): Hit[] {
  const hits: Hit[] = [];
  const n = words.length;
  for (let i = 0; i < n; i++) {
    let shortest: [number, string] | null = null;
    let compBest: [number, string] | null = null;
    let fuzzy: [number, string] | null = null;

    for (let size = 1; size <= MAX_WINDOW; size++) {
      if (i + size > n) break;
      const window = words.slice(i, i + size);
      const joinedRaw = window.map((w) => w[4]).join("");
      const key = norm(joinedRaw);
      if (!key) continue;

      let label = targets.lookup(key);
      if (label === null) label = targets.lookupCase(normCs(joinedRaw));
      if (label === null) label = targets.digitLookup(digitsOf(joinedRaw));
      if (label === null) label = matchGeneric(window, joinedRaw);
      if (label === null && size === 1) label = targets.substringLookup(window[0][4]);

      if (label) {
        if (isCompositeLabel(label)) compBest = [size, label];
        else if (shortest === null) shortest = [size, label];
      } else if (
        FUZZY_ENABLED &&
        shortest === null &&
        fuzzy === null &&
        size <= FUZZY_MAX_WINDOW
      ) {
        const fl = targets.fuzzyLookup(key);
        if (fl) fuzzy = [size, `fuzzy:${fl}`];
      }
    }

    const chosen = compBest ?? shortest ?? fuzzy;
    if (!chosen) continue;
    const [size, label] = chosen;
    const window = words.slice(i, i + size);
    const text = window.map((w) => w[4]).join(" ");
    for (const w of window) {
      hits.push([[w[0], w[1], w[2], w[3]], label, text]);
    }
  }
  hits.push(...emailHits(words));
  return dedupeHits(hits);
}

function emailHits(words: Word[]): Hit[] {
  let joined = "";
  const spans: Array<[number, number, Word]> = [];
  for (const word of words) {
    if (joined) joined += " ";
    const start = joined.length;
    joined += word[4];
    spans.push([start, joined.length, word]);
  }
  const hits: Hit[] = [];
  EMAIL_PATTERN.lastIndex = 0;
  for (const match of joined.matchAll(EMAIL_PATTERN)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    for (const [wordStart, wordEnd, word] of spans) {
      if (wordStart < end && wordEnd > start) {
        hits.push([[word[0], word[1], word[2], word[3]], "email", match[0]]);
      }
    }
  }
  return hits;
}

function dedupeHits(hits: Hit[]): Hit[] {
  const seen = new Set<string>();
  const out: Hit[] = [];
  for (const hit of hits) {
    const key = `${hit[0].join(",")}|${hit[1]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(hit);
  }
  return out;
}

export function tokenize(line: string): Word[] {
  const words: Word[] = [];
  let x = 0;
  for (const tok of line.split(/\s+/).filter(Boolean)) {
    const w = tok.length * 6;
    words.push([x, 100, x + w, 112, tok]);
    x += w + 6;
  }
  return words;
}
