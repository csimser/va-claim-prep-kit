const CONF_TRANS: Record<string, string> = {
  "0": "o",
  "1": "l",
  "2": "z",
  "3": "e",
  "5": "s",
  "6": "g",
  "8": "b",
  "9": "g",
};
const CONF_PAIRS: Array<[string, string]> = [
  ["rn", "m"],
  ["vv", "w"],
  ["cl", "d"],
  ["nn", "m"],
];

function isAlnum(ch: string): boolean {
  return /\p{L}|\p{N}/u.test(ch);
}

export function norm(s: string): string {
  const folded = s.normalize("NFKD");
  let out = "";
  for (const ch of folded) {
    if (isAlnum(ch)) out += ch.toLowerCase();
  }
  return out;
}

export function normCs(s: string): string {
  const folded = s.normalize("NFKD");
  let out = "";
  for (const ch of folded) {
    if (isAlnum(ch)) out += ch;
  }
  return out;
}

export function digitsOf(s: string): string {
  let out = "";
  for (const ch of s) {
    if (ch >= "0" && ch <= "9") out += ch;
  }
  return out;
}

export function confusableKey(k: string): string {
  let out = "";
  for (const ch of k) out += CONF_TRANS[ch] ?? ch;
  for (const [a, b] of CONF_PAIRS) out = out.split(a).join(b);
  return out;
}

export function withinDistance1(a: string, b: string): boolean {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;

  if (la === lb) {
    let diff = 0;
    for (let i = 0; i < la; i++) {
      if (a[i] !== b[i]) {
        diff += 1;
        if (diff > 1) return false;
      }
    }
    return diff === 1;
  }

  let left = a;
  let right = b;
  if (left.length > right.length) {
    left = b;
    right = a;
  }
  let i = 0;
  let j = 0;
  let skipped = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      i += 1;
      j += 1;
    } else {
      if (skipped) return false;
      skipped = 1;
      j += 1;
    }
  }
  return true;
}
