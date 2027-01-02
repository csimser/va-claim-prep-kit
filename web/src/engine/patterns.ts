import {
  GENERIC_PHONE,
  GENERIC_PHONE_BARE10,
  GENERIC_ZIP,
} from "./constants";

export type GenericPattern = [RegExp, string, boolean];

const FMP_SEP = "[\\s/\\-]?";
const SSN_LABEL =
  "(?:SPONSOR|SPONSORS|SPONSOR'S|SVC|SERVICE|MBR|MEMBER|PT|PATIENT|EMPLOYEE|VET|VETERAN)?[\\s/.\\-]{0,3}SS(?:AN|N)";

export function buildGenericPatterns(): GenericPattern[] {
  const pats: GenericPattern[] = [
    [new RegExp(`(?<!\\d)\\d{2}${FMP_SEP}\\d{3}-\\d{2}-\\d{4}(?!\\d)`, "g"), "SSN-pattern+fmp", false],
    [new RegExp(`(?<!\\d)\\d{3}-\\d{2}-\\d{4}${FMP_SEP}\\d{2}(?!\\d)`, "g"), "SSN-pattern+fmp", false],
    [/\d{3}-\d{2}-\d{4}/g, "SSN-pattern", false],
    [/[X*x#]{3}-[X*x#]{2}-\d{4}/g, "masked-SSN", false],
    [
      new RegExp(
        `${SSN_LABEL}[:#/\\s.\\-]{0,3}(?:\\d{2}[\\s/\\-]?)?\\d{3}[\\s\\-]?\\d{2}[\\s\\-]?\\d{4}(?:[\\s/\\-]?\\d{2})?(?!\\d)`,
        "gi",
      ),
      "SSN-labeled",
      false,
    ],
  ];

  if (GENERIC_PHONE) {
    pats.push(
      [/\bDSN[:#\s]{0,3}(?:\d{3}[\s.\-]?)?\d{3}[\s.\-]?\d{4}/gi, "phone-DSN", false],
      [/(?<![\d\-])(?:\+?1[\s.\-]?)?\(\d{3}\)\s?\d{3}[\s.\-]?\d{4}(?![\d\-])/g, "phone", false],
      [/(?<![\d\-.])(?:\+?1[\s.\-]?)?\d{3}[.\-]\d{3}[.\-]\d{4}(?![\d\-])/g, "phone", false],
      [/(?<![\d\-])\+1[\s.\-]?\d{3}[\s.\-]?\d{3}[\s.\-]?\d{4}(?![\d\-])/g, "phone", false],
    );
    if (GENERIC_PHONE_BARE10) {
      pats.push([/(?<!\d)\d{10}(?!\d)/g, "phone-10digit", true]);
    }
  }

  if (GENERIC_ZIP) {
    pats.push([/\b\d{5}(?:-\d{4})?\b/g, "zip-generic", true]);
  }
  return pats;
}

export const GENERIC_PATTERNS = buildGenericPatterns();

export const EMAIL_PATTERN =
  /[A-Za-z0-9]+(?:\s*[._%+\-]\s*[A-Za-z0-9]+)*\s*(?:@|\(\s*at\s*\)|\[\s*at\s*\])\s*[A-Za-z0-9]+(?:\s*[.\-]\s*[A-Za-z0-9]+)+/gi;
