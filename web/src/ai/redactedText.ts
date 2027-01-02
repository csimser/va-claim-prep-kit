import type { IdentifierInput } from "../engine/buildTargets";
import { digitsOf } from "../engine/normalize";
import { EMAIL_PATTERN } from "../engine/patterns";

export function redactPlainText(
  text: string,
  identifiers: IdentifierInput,
  extraTerms: string[] = [],
): string {
  let out = text;
  EMAIL_PATTERN.lastIndex = 0;
  out = out.replace(EMAIL_PATTERN, "[REDACTED]");
  for (const term of extraTerms) {
    if (term.trim().length < 3) continue;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(escaped, "gi"), "[REDACTED]");
  }
  const values = [
    identifiers.last,
    identifiers.first,
    identifiers.middle,
    identifiers.dob,
    identifiers.ssn,
    identifiers.edipi,
    identifiers.street,
    identifiers.city,
    identifiers.zip,
  ].filter((value) => value.trim().length >= 3);

  for (const value of values.sort((a, b) => b.length - a.length)) {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(escaped, "gi"), "[REDACTED]");
  }

  const ssn = digitsOf(identifiers.ssn);
  if (ssn.length === 9) {
    out = out.replace(new RegExp(ssn, "g"), "[REDACTED]");
  }
  const edipi = digitsOf(identifiers.edipi);
  if (edipi.length >= 8) {
    out = out.replace(new RegExp(edipi, "g"), "[REDACTED]");
  }
  return out;
}

export function textContainsIdentifier(text: string, identifiers: IdentifierInput): boolean {
  const hay = text.toLowerCase();
  const checks = [
    identifiers.last,
    identifiers.first,
    identifiers.ssn,
    digitsOf(identifiers.ssn),
    identifiers.dob,
    identifiers.street,
  ].filter((value) => value.trim().length >= 3);
  return checks.some((value) => hay.includes(value.toLowerCase()));
}
