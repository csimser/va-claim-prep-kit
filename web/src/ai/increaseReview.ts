export type RatedCondition = {
  name: string;
  diagnosticCode: string;
  percent: number;
  effectiveDate: string;
  yearsRated: string;
};

export type RecordText = {
  fileName: string;
  text: string;
};

export const RECENT_RECORD_NOTE =
  "Include recent records, VA and private, from about the last 1 to 2 years. An increase is judged on current severity, not on service treatment records alone.";

export const RATING_SOURCE_NOTE =
  "These facts are on the rating decision letter or on VA.gov. This step is optional.";

const HIGHER = "Evidence supports a higher tier";
const CURRENT = "Evidence supports the current rating";
const CAUTION = "Caution: recent evidence looks weaker than the current rating";

const SPINE_CODES = new Set(["5237", "5238", "5239", "5240", "5241", "5242", "5243"]);

export function yearsRated(condition: RatedCondition, asOf: Date): number | null {
  if (condition.effectiveDate) {
    const start = new Date(`${condition.effectiveDate}T00:00:00Z`);
    if (!Number.isNaN(start.getTime())) {
      let years = asOf.getUTCFullYear() - start.getUTCFullYear();
      const anniversary = Date.UTC(asOf.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
      if (asOf.getTime() < anniversary) years -= 1;
      return Math.max(0, years);
    }
  }
  const stated = Number(condition.yearsRated);
  return Number.isFinite(stated) && condition.yearsRated.trim() !== "" ? stated : null;
}

export function protectionFacts(years: number | null, percent: number): string[] {
  const facts: string[] = [];
  if (years === null) {
    facts.push("Years rated were not entered, so 38 CFR 3.344, 3.951, and 3.957 cannot be applied from the dates given.");
    return facts;
  }
  facts.push(`Rated for ${years} year${years === 1 ? "" : "s"} on the dates entered.`);
  if (years >= 5) {
    facts.push("38 CFR 3.344(c): paragraphs (a) and (b) apply to ratings which have continued for long periods at the same level (5 years or more). They do not apply to disabilities which have not become stabilized and are likely to improve.");
  } else {
    facts.push("38 CFR 3.344(c): the 5-year stabilization rules in paragraphs (a) and (b) apply to ratings continued for 5 years or more. This rating has not reached 5 years on the dates entered.");
  }
  if (years >= 10) {
    facts.push("38 CFR 3.957: service connection in effect for 10 or more years will not be severed except upon a showing that the original grant was based on fraud or it is clearly shown from military records that the person did not have the requisite service or character of discharge.");
  }
  if (years >= 20) {
    facts.push("38 CFR 3.951(b): a disability continuously rated at or above any evaluation for 20 or more years will not be reduced to less than such evaluation except upon a showing that such rating was based on fraud.");
  }
  facts.push("38 CFR 3.951(a): a readjustment to the Schedule for Rating Disabilities shall not be grounds for reduction of a disability rating in effect on the date of the readjustment unless medical evidence establishes that the disability has actually improved.");
  if (percent >= 100) {
    facts.push("38 CFR 3.343(a): total disability ratings, when warranted by the severity of the condition and not granted purely because of hospital, surgical, or home treatment, or individual unemployability, will not be reduced, in the absence of clear error, without examination showing material improvement.");
  }
  return facts;
}

function thoracolumbarTier(flexion: number): number {
  if (flexion <= 30) return 40;
  if (flexion <= 60) return 20;
  if (flexion <= 85) return 10;
  return 0;
}

function findDate(text: string, index: number): string {
  const window = text.slice(Math.max(0, index - 180), index + 180);
  const iso = window.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const us = window.match(/\b(\d{1,2}\/\d{1,2}\/20\d{2})\b/);
  if (us) return us[1];
  return "";
}

function parseDate(value: string): Date | null {
  if (!value) return null;
  if (value.includes("/")) {
    const [month, day, year] = value.split("/").map(Number);
    return new Date(Date.UTC(year, month - 1, day));
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isRecent(dateText: string, asOf: Date): boolean {
  const date = parseDate(dateText);
  if (!date) return false;
  const ageMs = asOf.getTime() - date.getTime();
  const twoYears = 2 * 365.25 * 24 * 60 * 60 * 1000;
  return ageMs >= 0 && ageMs <= twoYears;
}

type FlexionHit = {
  degrees: number;
  date: string;
  fileName: string;
  quote: string;
};

function findFlexion(records: RecordText[], asOf: Date): FlexionHit | null {
  const pattern = /forward flexion of the thoracolumbar spine(?:\s+(?:is|was|of|limited to))?\s+(\d+)\s+degrees/gi;
  let latest: FlexionHit | null = null;
  for (const record of records) {
    for (const match of record.text.matchAll(pattern)) {
      const date = findDate(record.text, match.index ?? 0);
      if (!isRecent(date, asOf)) continue;
      const hit = {
        degrees: Number(match[1]),
        date,
        fileName: record.fileName,
        quote: match[0],
      };
      if (!latest || (parseDate(hit.date)?.getTime() ?? 0) >= (parseDate(latest.date)?.getTime() ?? 0)) {
        latest = hit;
      }
    }
  }
  return latest;
}

function sentenceWith(text: string, pattern: RegExp): string {
  const match = text.match(pattern);
  if (!match || match.index === undefined) return "";
  const start = text.lastIndexOf(".", match.index) + 1;
  const end = text.indexOf(".", match.index);
  return text.slice(start, end === -1 ? text.length : end + 1).trim();
}

export function reviewRatedConditions(
  conditions: RatedCondition[],
  records: RecordText[],
  asOf = new Date(),
  snapshotDate = "",
): string {
  if (conditions.length === 0) return "";
  const lines: string[] = [
    "Increase review",
    "This is research to bring to an accredited VSO. It is not a rating decision, and it is not advice on whether to file.",
    "Only what is documented is used. Every fact below cites the record or the regulation.",
    RECENT_RECORD_NOTE,
    snapshotDate ? `Bundled regulation snapshot issue date: ${snapshotDate}. The current text at ecfr.gov governs a filing.` : "",
    "38 CFR 3.400(o)(2): the effective date of an increase is the earliest date it is factually ascertainable that an increase in disability had occurred if a complete claim or intent to file is received within 1 year from such date; otherwise, the date of receipt of the claim. Medical records may set that date only if the claim or intent to file is received within 1 year of the report, and only for a disability already service-connected.",
    "38 CFR 3.155(b): if VA receives a complete claim within 1 year of an intent to file, VA will consider the complete claim filed as of the date the intent to file was received.",
    "Filing for an increase can lead to a new examination, and VA can lower a rating. This review does not say whether to file.",
    "",
  ].filter((line, index, all) => line !== "" || all[index - 1] !== "");

  for (const condition of conditions) {
    const years = yearsRated(condition, asOf);
    lines.push(`Condition: ${condition.name}`);
    lines.push(`Diagnostic code: ${condition.diagnosticCode || "not entered"}`);
    lines.push(`Current rating entered: ${condition.percent}%`);
    lines.push(...protectionFacts(years, condition.percent));

    const code = condition.diagnosticCode.trim();
    if (SPINE_CODES.has(code)) {
      const hit = findFlexion(records, asOf);
      if (!hit) {
        lines.push("No recent record in the last 2 years documents forward flexion of the thoracolumbar spine in degrees. No tier comparison was made.");
      } else {
        const tier = thoracolumbarTier(hit.degrees);
        lines.push(`Documented finding: ${hit.quote}. Source: ${hit.fileName}, ${hit.date}.`);
        lines.push("38 CFR 4.71a general rating formula: forward flexion of the thoracolumbar spine 30 degrees or less is 40 percent; greater than 30 degrees but not greater than 60 degrees is 20 percent; greater than 60 degrees but not greater than 85 degrees is 10 percent.");
        if (tier > condition.percent) {
          lines.push(`${HIGHER}: ${tier} percent. The recent documented flexion is ${hit.degrees} degrees.`);
        } else if (tier === condition.percent) {
          lines.push(`${CURRENT}. The recent documented flexion is ${hit.degrees} degrees, which matches the entered ${condition.percent} percent tier.`);
        } else {
          lines.push(`${CAUTION}. The recent documented flexion is ${hit.degrees} degrees, which matches a ${tier} percent flexion tier, below the entered ${condition.percent} percent.`);
        }
        lines.push("A new examination can be ordered when an increase is claimed, and VA can lower a rating. This is not a statement about whether to file.");
      }
    } else {
      lines.push("This review compares documented thoracolumbar flexion only for diagnostic codes that use the 38 CFR 4.71a spine formula. No tier comparison was made for this code.");
    }
    lines.push("");
  }

  const joined = records.map((record) => record.text).join("\n");
  for (const condition of conditions) {
    const name = condition.name.trim();
    if (!name) continue;
    const secondary = new RegExp(`secondary to ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
    const quote = sentenceWith(joined, secondary);
    if (quote) {
      lines.push(`Secondary flag: a record states a condition is secondary to ${name}. Nexus evidence would need to document that link. Quote: ${quote}`);
    }
  }
  const work = sentenceWith(joined, /unable to (?:secure|maintain) (?:substantially gainful )?(?:employment|work)|unemployab/i);
  if (work && conditions.length > 0) {
    lines.push(`TDIU flag: a record documents work limitation. 38 CFR 4.16 addresses total disability ratings based on unemployability. Quote: ${work}`);
  }
  return lines.join("\n").trim() + "\n";
}

export function ratedContext(conditions: RatedCondition[]): string {
  if (conditions.length === 0) return "";
  const rows = conditions.map((condition) => {
    const code = condition.diagnosticCode || "code not entered";
    const when = condition.effectiveDate || (condition.yearsRated ? `${condition.yearsRated} years` : "date not entered");
    return `- ${condition.name}; diagnostic code ${code}; current rating ${condition.percent}%; rated since ${when}`;
  });
  return [
    "Already rated conditions entered by the user:",
    ...rows,
    RECENT_RECORD_NOTE,
    "For each rated condition, compare the bundled Part 4 criteria with recent documented evidence and use one of these labels only: Evidence supports a higher tier; Evidence supports the current rating; Caution: recent evidence looks weaker than the current rating.",
    "Cite the document and date. State reduction-protection facts from 38 CFR 3.344, 3.951, and 3.957 when the years rated support them. State the 38 CFR 3.400(o)(2) effective-date rule and that an intent to file under 38 CFR 3.155 can preserve the date.",
    "Do not tell the user whether to file. Filing for an increase can lead to a new exam, and VA can lower a rating.",
  ].join("\n");
}
