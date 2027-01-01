import type { IdentifierInput } from "../engine/buildTargets";
import { digitsOf } from "../engine/normalize";

export function redactPlainText(text: string, identifiers: IdentifierInput): string {
  let out = text;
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
