import {
  FUZZY_CONFUSABLES,
  FUZZY_ENABLED,
  FUZZY_LABEL_PREFIXES,
  FUZZY_MIN_LEN,
  FUZZY_NAME_MIN_LEN,
  MIN_KEY_CHARS,
} from "./constants";
import { confusableKey, norm, normCs, withinDistance1 } from "./normalize";

export class Targets {
  literals: Array<[string, string]> = [];
  keys = new Map<string, string>();
  patterns: Array<[RegExp, string]> = [];
  fuzzyByLen = new Map<number, Array<[string, string]>>();
  confusable: Array<[string, string]> = [];
  digitIds: Array<[string, string]> = [];
  caseKeys = new Map<string, string>();
  categories: string[] = [];
  nameParts: Array<{
    key: string;
    raw: string;
    label: string;
    mode: "all" | "capitalized";
    common: boolean;
  }> = [];

  add(raw: string, label: string, minChars: number | null = null): boolean {
    if (!raw) return false;
    raw = raw.trim();
    const k = norm(raw);
    const floor = minChars === null ? MIN_KEY_CHARS : minChars;
    if (k.length < floor) return false;
    this.literals.push([raw, label]);
    if (!this.keys.has(k)) this.keys.set(k, label);

    const fuzzyFloor = this.isName(label) ? FUZZY_NAME_MIN_LEN : FUZZY_MIN_LEN;
    if (FUZZY_ENABLED && k.length >= fuzzyFloor && this.fuzzyOk(label)) {
      const bucket = this.fuzzyByLen.get(k.length) ?? [];
      bucket.push([k, label]);
      this.fuzzyByLen.set(k.length, bucket);
      if (FUZZY_CONFUSABLES && /^[a-z]+$/.test(k)) {
        this.confusable.push([confusableKey(k), label]);
      }
    }
    return true;
  }

  addCaseSensitive(raw: string, label: string): boolean {
    if (!raw) return false;
    const k = normCs(raw.trim());
    if (!k) return false;
    this.literals.push([raw.trim(), label]);
    if (!this.caseKeys.has(k)) this.caseKeys.set(k, label);
    return true;
  }

  addDigitId(digits: string, label: string): void {
    if (digits && /^[0-9]+$/.test(digits)) this.digitIds.push([digits, label]);
  }

  addKeyPattern(regex: RegExp, label: string): void {
    this.patterns.push([regex, label]);
  }

  addNameSubstring(
    part: string,
    label: string,
    mode: "all" | "capitalized",
    common: boolean,
  ): void {
    const raw = part.trim();
    const key = norm(raw);
    if (key.length < 4) return;
    this.nameParts.push({ key, raw, label, mode, common });
  }

  substringLookup(raw: string): string | null {
    const key = norm(raw);
    const ckey = normCs(raw);
    if (!key) return null;
    for (const part of this.nameParts) {
      if (key.length <= part.key.length || !key.includes(part.key)) continue;
      if (part.common && !identifierLike(raw, key, this.nameParts, part.key)) continue;
      if (part.mode === "capitalized") {
        const titled = part.raw.slice(0, 1).toUpperCase() + part.raw.slice(1).toLowerCase();
        if (!ckey.includes(normCs(titled)) && !ckey.includes(normCs(part.raw.toUpperCase()))) {
          continue;
        }
      }
      return `${part.label}-inside`;
    }
    return null;
  }

  addCategory(name: string): void {
    if (!this.categories.includes(name)) this.categories.push(name);
  }

  private fuzzyOk(label: string): boolean {
    return FUZZY_LABEL_PREFIXES.some((p) => label.startsWith(p));
  }

  private isName(label: string): boolean {
    return label.startsWith("name") || label.startsWith("extra-name");
  }

  lookup(key: string): string | null {
    const lab = this.keys.get(key);
    if (lab !== undefined) return lab;
    for (const [regex, label] of this.patterns) {
      const anchored = new RegExp(`^(?:${regex.source})$`, regex.flags.replace("g", ""));
      if (anchored.test(key)) return label;
    }
    return null;
  }

  lookupCase(ckey: string): string | null {
    return this.caseKeys.get(ckey) ?? null;
  }

  digitLookup(digits: string): string | null {
    if (!digits || this.digitIds.length === 0) return null;
    for (const [ident, label] of this.digitIds) {
      if (digits.length >= ident.length && digits.includes(ident)) return label;
    }
    return null;
  }

  fuzzyLookup(key: string): string | null {
    const n = key.length;
    if (n < FUZZY_MIN_LEN) return null;
    for (const candLen of [n - 1, n, n + 1]) {
      for (const [tkey, label] of this.fuzzyByLen.get(candLen) ?? []) {
        if (withinDistance1(key, tkey)) return label;
      }
    }
    if (this.confusable.length) {
      const ck = confusableKey(key);
      if (ck.length >= FUZZY_MIN_LEN) {
        for (const [tkey, label] of this.confusable) {
          if (Math.abs(ck.length - tkey.length) > 1) continue;
          if (ck === tkey || withinDistance1(ck, tkey)) return label;
        }
      }
    }
    return null;
  }

  get size(): number {
    return this.keys.size;
  }
}

function identifierLike(
  raw: string,
  key: string,
  parts: Targets["nameParts"],
  selfKey: string,
): boolean {
  if (/[@\d_]/.test(raw)) return true;
  if (/[A-Za-z0-9][.\-][A-Za-z0-9]/.test(raw)) return true;
  return parts.some((part) => part.key !== selfKey && key.includes(part.key));
}

export function addFmpForms(t: Targets, digits: string, label: string): void {
  const d = digits.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  t.addKeyPattern(new RegExp(`^\\d{2}${d}$`), `${label}+fmp`);
  t.addKeyPattern(new RegExp(`^${d}\\d{2}$`), `${label}+fmp`);
}
