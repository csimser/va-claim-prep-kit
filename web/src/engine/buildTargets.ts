import {
  COMMON_WORD_NAMES,
  FUZZY_CONFUSABLES,
  FUZZY_ENABLED,
  FUZZY_MIN_LEN,
  GENERIC_PHONE,
  GENERIC_PHONE_BARE10,
  GENERIC_ZIP,
  MIN_KEY_CHARS,
  MIN_NAME_CHARS,
  STREET_EQUIV,
} from "./constants";
import { dobVariants, parseDob } from "./dates";
import { digitsOf, norm } from "./normalize";
import { addFmpForms, Targets } from "./targets";

export type IdentifierInput = {
  last: string;
  first: string;
  middle: string;
  dob: string;
  ssn: string;
  edipi: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  commonWordMode?: "all" | "capitalized" | "skip";
};

const STREET_MAP = new Map<string, Set<string>>();
for (const [a, b] of STREET_EQUIV) {
  if (!STREET_MAP.has(a)) STREET_MAP.set(a, new Set());
  if (!STREET_MAP.has(b)) STREET_MAP.set(b, new Set());
  STREET_MAP.get(a)!.add(a);
  STREET_MAP.get(a)!.add(b);
  STREET_MAP.get(b)!.add(a);
  STREET_MAP.get(b)!.add(b);
}

export function nameVariants(first: string, middle: string, last: string): string[] {
  const out: string[] = [];
  const f = first.trim();
  const mi = middle.trim();
  const l = last.trim();
  const m1 = mi ? mi[0] : "";
  if (f && l) {
    out.push(`${l}, ${f}`, `${f} ${l}`, `${l} ${f}`, `${l},${f}`);
    if (mi) {
      out.push(
        `${l}, ${f} ${mi}`,
        `${f} ${mi} ${l}`,
        `${l}, ${f} ${m1}`,
        `${f} ${m1} ${l}`,
        `${l}, ${f} ${m1}.`,
        `${f} ${m1}. ${l}`,
        `${l} ${f} ${mi}`,
      );
    }
  }
  return out;
}

export function streetVariants(street: string): string[] {
  const tokens = street.trim().split(/(\s+)/);
  const options: string[][] = [];
  let expandable = 0;
  for (const tok of tokens) {
    const bare = tok.trim().replace(/^[.,]+|[.,]+$/g, "").toLowerCase();
    const alts = STREET_MAP.get(bare);
    if (alts && expandable < 3) {
      expandable += 1;
      options.push([...alts].sort());
    } else {
      options.push([tok]);
    }
  }
  const out: string[] = [];
  const walk = (idx: number, acc: string[]) => {
    if (out.length >= 16) return;
    if (idx === options.length) {
      out.push(acc.join(""));
      return;
    }
    for (const choice of options[idx]) {
      walk(idx + 1, [...acc, choice]);
      if (out.length >= 16) return;
    }
  };
  walk(0, []);
  return out;
}

function addNamePart(
  t: Targets,
  part: string,
  label: string,
  mode: "all" | "capitalized" | "skip",
): boolean {
  const k = norm(part);
  if (!k) return false;
  if (k.length <= 3) return false;
  if (COMMON_WORD_NAMES.has(k)) {
    if (mode === "skip") return false;
    if (mode === "capitalized") {
      t.addCaseSensitive(part.slice(0, 1).toUpperCase() + part.slice(1), label);
      t.addCaseSensitive(part.toUpperCase(), label);
      return true;
    }
  }
  return t.add(part, label, MIN_NAME_CHARS);
}

export function buildTargets(input: IdentifierInput): Targets {
  const t = new Targets();
  const mode = input.commonWordMode ?? "all";

  for (const [part, label, cat] of [
    [input.last, "name-last", "last name"],
    [input.first, "name-first", "first name"],
    [input.middle, "name-middle", "middle name"],
  ] as Array<[string, string, string]>) {
    if (!part) continue;
    if (addNamePart(t, part, label, mode)) {
      const common = COMMON_WORD_NAMES.has(norm(part));
      const subMode = common && mode === "capitalized" ? "capitalized" : "all";
      t.addNameSubstring(part, label, subMode, common);
      t.addCategory(`${cat} (standalone, whole word, every occurrence)`);
    }
  }

  let generated = 0;
  for (const v of nameVariants(input.first, input.middle, input.last)) {
    if (t.add(v, "name-full")) generated += 1;
  }
  if (generated) {
    t.addCategory("full-name orderings (Last First / First Last / with middle)");
  }

  const parsed = parseDob(input.dob);
  if (!parsed) throw new Error(`could not parse DOB: ${input.dob}`);
  const [y, m, d] = parsed;
  for (const v of dobVariants(y, m, d)) t.add(v, "dob");
  t.addCategory("date of birth (all numeric / month-name / fused formats)");

  const ssnDigits = digitsOf(input.ssn);
  if (ssnDigits.length !== 9) throw new Error("SSN must have 9 digits");
  t.add(`${ssnDigits.slice(0, 3)}-${ssnDigits.slice(3, 5)}-${ssnDigits.slice(5)}`, "ssn-dashed");
  t.add(ssnDigits, "ssn-plain");
  t.add(`${ssnDigits.slice(0, 3)} ${ssnDigits.slice(3, 5)} ${ssnDigits.slice(5)}`, "ssn-spaced");
  addFmpForms(t, ssnDigits, "ssn");
  t.addDigitId(ssnDigits, "ssn-digits");
  t.addCategory(
    "SSN (dashed, plain, spaced, masked, with FMP either side, and fused with SSN/SSAN/SPONSOR-style labels)",
  );

  if (input.edipi) {
    const digits = digitsOf(input.edipi);
    t.add(input.edipi, "edipi");
    t.addCategory("DOD ID / EDIPI (with FMP either side)");
    if (digits && digits !== norm(input.edipi)) t.add(digits, "edipi");
    if (digits) {
      addFmpForms(t, digits, "edipi");
      t.addDigitId(digits, "edipi-digits");
    }
  }

  if (input.street) {
    for (const v of streetVariants(input.street)) t.add(v, "addr-street");
    t.add(input.street, "addr-street");
    t.addCategory("street address");
  }
  if (input.city && t.add(input.city, "addr-city")) t.addCategory("city");
  if (input.state) t.add(input.state, "addr-state");
  if (input.zip && t.add(input.zip, "addr-zip")) t.addCategory("ZIP (entered value)");

  for (const combo of [
    `${input.city}, ${input.state} ${input.zip}`,
    `${input.city} ${input.state} ${input.zip}`,
    `${input.city}, ${input.state}`,
    `${input.street}, ${input.city}, ${input.state} ${input.zip}`,
    `${input.street} ${input.city} ${input.state} ${input.zip}`,
  ]) {
    if (combo.replace(/^[ ,]+|[ ,]+$/g, "").length > 3) {
      t.add(combo, "addr-combined");
    }
  }

  t.addCategory("SSN-shaped patterns (any SSN, not just yours)");
  if (GENERIC_PHONE) {
    let cat = "phone numbers ((XXX) XXX-XXXX, XXX-XXX-XXXX, XXX.XXX.XXXX, +1, DSN";
    cat += GENERIC_PHONE_BARE10 ? ", bare 10-digit)" : ")";
    t.addCategory(cat);
  }
  if (GENERIC_ZIP) {
    t.addCategory("generic ZIP pattern \\d{5}(-\\d{4})? [may over-match other 5-digit numbers]");
  }
  if (FUZZY_ENABLED) {
    let cat = `fuzzy variants of names/IDs (edit distance 1, min ${FUZZY_MIN_LEN} chars`;
    cat += FUZZY_CONFUSABLES ? "; plus OCR confusables rn/m, vv/w, cl/d, 0/o, 1/l, 5/s)" : ")";
    t.addCategory(cat);
    t.addCategory(
      "NOT searched: handwriting, signatures, barcodes, provider and dependent names, insurance/member IDs",
    );
  }
  return t;
}
