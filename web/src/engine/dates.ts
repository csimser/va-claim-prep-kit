import { MONTHS, MIN_KEY_CHARS } from "./constants";
import { norm } from "./normalize";

export function dobVariants(y: number, m: number, d: number): string[] {
  const monFull = MONTHS[m - 1];
  const monAbbr = monFull.slice(0, 3);
  const yy = String(y).slice(2);
  const pad = (n: number) => String(n).padStart(2, "0");
  return [
    `${pad(m)}/${pad(d)}/${y}`,
    `${m}/${d}/${y}`,
    `${pad(m)}-${pad(d)}-${y}`,
    `${m}-${d}-${y}`,
    `${pad(m)}.${pad(d)}.${y}`,
    `${m}.${d}.${y}`,
    `${pad(m)}${pad(d)}${y}`,
    `${y}${pad(m)}${pad(d)}`,
    `${y}-${pad(m)}-${pad(d)}`,
    `${y}/${pad(m)}/${pad(d)}`,
    `${y}.${pad(m)}.${pad(d)}`,
    `${pad(d)} ${monAbbr} ${y}`,
    `${d} ${monAbbr} ${y}`,
    `${pad(d)}-${monAbbr}-${y}`,
    `${d}-${monAbbr}-${y}`,
    `${pad(d)}/${monAbbr}/${y}`,
    `${pad(d)}${monAbbr}${y}`,
    `${d}${monAbbr}${y}`,
    `${pad(d)} ${monFull} ${y}`,
    `${d} ${monFull} ${y}`,
    `${pad(d)}${monFull}${y}`,
    `${monFull} ${d}, ${y}`,
    `${monFull} ${pad(d)}, ${y}`,
    `${monFull} ${d} ${y}`,
    `${monAbbr} ${d}, ${y}`,
    `${monAbbr} ${pad(d)}, ${y}`,
    `${monAbbr}. ${d}, ${y}`,
    `${monAbbr}. ${pad(d)}, ${y}`,
    `${monAbbr} ${d} ${y}`,
    `${pad(m)}/${pad(d)}/${yy}`,
    `${pad(m)}-${pad(d)}-${yy}`,
  ];
}

export function parseDob(raw: string): [number, number, number] | null {
  const text = raw.trim();
  const patterns: Array<[RegExp, "mdy" | "ymd"]> = [
    [/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/, "mdy"],
    [/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/, "ymd"],
    [/^(\d{4})(\d{2})(\d{2})$/, "ymd"],
  ];
  for (const [pat, order] of patterns) {
    const mt = text.match(pat);
    if (!mt) continue;
    const a = Number(mt[1]);
    const b = Number(mt[2]);
    const c = Number(mt[3]);
    const y = order === "mdy" ? c : a;
    const m = order === "mdy" ? a : b;
    const d = order === "mdy" ? b : c;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    ) {
      return [y, m, d];
    }
    return null;
  }
  return null;
}

export function distinctDobFormats(y: number, m: number, d: number): number {
  return new Set(
    dobVariants(y, m, d)
      .map(norm)
      .filter((k) => k.length >= MIN_KEY_CHARS),
  ).size;
}
