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

export type ReviewBadge = "Higher tier supported" | "Current rating supported" | "Caution" | "No comparison";

export type LabeledFact = {
  label: string;
  value: string;
};

export type RegulationQuote = {
  cite: string;
  text: string;
};

export type ConditionReview = {
  name: string;
  diagnosticCode: string;
  currentPercent: number;
  supportedPercent: number | null;
  badge: ReviewBadge;
  finding: string;
  citation: string;
  protection: LabeledFact[];
  effectiveDate: LabeledFact[];
  regulations: RegulationQuote[];
  note: string;
};

export type IncreaseReview = {
  header: LabeledFact[];
  conditions: ConditionReview[];
  flags: string[];
};

const HIGHER = "Evidence supports a higher tier";
const CURRENT = "Evidence supports the current rating";
const CAUTION = "Caution: recent evidence looks weaker than the current rating";

const EFFECTIVE_DATE_QUOTE =
  "The effective date of an increase is the earliest date it is factually ascertainable that an increase in disability had occurred if a complete claim or intent to file is received within 1 year from such date; otherwise, the date of receipt of the claim. Medical records may set that date only if the claim or intent to file is received within 1 year of the report, and only for a disability already service-connected.";

const INTENT_QUOTE =
  "If VA receives a complete claim within 1 year of an intent to file, VA will consider the complete claim filed as of the date the intent to file was received.";

const SPINE_QUOTE =
  "Forward flexion of the thoracolumbar spine 30 degrees or less is 40 percent; greater than 30 degrees but not greater than 60 degrees is 20 percent; greater than 60 degrees but not greater than 85 degrees is 10 percent.";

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

function protectionRows(years: number | null, percent: number): { rows: LabeledFact[]; quotes: RegulationQuote[] } {
  const rows: LabeledFact[] = [];
  const quotes: RegulationQuote[] = [];
  if (years === null) {
    rows.push({
      label: "Years rated",
      value: "Not entered, so 38 CFR 3.344, 3.951, and 3.957 cannot be applied from the dates given.",
    });
    return { rows, quotes };
  }
  rows.push({ label: "Years rated", value: `${years} year${years === 1 ? "" : "s"} on the dates entered.` });
  if (years >= 5) {
    rows.push({
      label: "Stabilization",
      value: "38 CFR 3.344(c): the 5-year rules apply to this rating. They do not apply if the disability has not become stabilized and is likely to improve.",
    });
  } else {
    rows.push({
      label: "Stabilization",
      value: "38 CFR 3.344(c): the 5-year rules apply to ratings continued for 5 years or more. This rating has not reached 5 years on the dates entered.",
    });
  }
  quotes.push({
    cite: "38 CFR 3.344(c)",
    text: "The provisions of paragraphs (a) and (b) of this section apply to ratings which have continued for long periods at the same level (5 years or more). They do not apply to disabilities which have not become stabilized and are likely to improve.",
  });
  if (years >= 10) {
    rows.push({
      label: "Service connection",
      value: "38 CFR 3.957: service connection in effect for 10 or more years is protected from severance except for fraud or missing requisite service.",
    });
    quotes.push({
      cite: "38 CFR 3.957",
      text: "Service connection for any disability or death granted or continued under title 38 U.S.C., which has been in effect for 10 or more years will not be severed except upon a showing that the original grant was based on fraud or it is clearly shown from military records that the person concerned did not have the requisite service or character of discharge.",
    });
  }
  if (years >= 20) {
    rows.push({
      label: "20-year rating",
      value: "38 CFR 3.951(b): a rating continued for 20 or more years is not reduced below that evaluation except for fraud.",
    });
    quotes.push({
      cite: "38 CFR 3.951(b)",
      text: "A disability which has been continuously rated at or above any evaluation of disability for 20 or more years for compensation purposes under laws administered by the Department of Veterans Affairs will not be reduced to less than such evaluation except upon a showing that such rating was based on fraud.",
    });
  }
  rows.push({
    label: "Schedule change",
    value: "38 CFR 3.951(a): a schedule readjustment is not grounds for reduction unless medical evidence shows actual improvement.",
  });
  quotes.push({
    cite: "38 CFR 3.951(a)",
    text: "A readjustment to the Schedule for Rating Disabilities shall not be grounds for reduction of a disability rating in effect on the date of the readjustment unless medical evidence establishes that the disability to be evaluated has actually improved.",
  });
  if (percent >= 100) {
    rows.push({
      label: "Total rating",
      value: "38 CFR 3.343(a): a total rating is not reduced, absent clear error, without an examination showing material improvement.",
    });
    quotes.push({
      cite: "38 CFR 3.343(a)",
      text: "Total disability ratings, when warranted by the severity of the condition and not granted purely because of hospital, surgical, or home treatment, or individual unemployability will not be reduced, in the absence of clear error, without examination showing material improvement in physical or mental condition.",
    });
  }
  return { rows, quotes };
}

function effectiveDateRows(): { rows: LabeledFact[]; quotes: RegulationQuote[] } {
  return {
    rows: [
      { label: "Effective date", value: "38 CFR 3.400(o)(2): an increase can be effective up to one year before the claim if the records show when the increase happened and the claim or intent to file arrives within that year." },
      { label: "Intent to file", value: "38 CFR 3.155(b): an intent to file can preserve the filing date if the complete claim arrives within 1 year." },
      { label: "Exam and rating", value: "Filing for an increase can lead to a new examination, and VA can lower a rating. This review does not say whether to file." },
    ],
    quotes: [
      { cite: "38 CFR 3.400(o)(2)", text: EFFECTIVE_DATE_QUOTE },
      { cite: "38 CFR 3.155(b)", text: INTENT_QUOTE },
    ],
  };
}

export function buildIncreaseReview(
  conditions: RatedCondition[],
  records: RecordText[],
  asOf = new Date(),
  snapshotDate = "",
): IncreaseReview | null {
  if (conditions.length === 0) return null;
  const review: IncreaseReview = {
    header: [
      { label: "Purpose", value: "This is research to bring to an accredited VSO. It is not a rating decision, and it is not advice on whether to file." },
      { label: "Recent records", value: RECENT_RECORD_NOTE },
      {
        label: "Snapshot date",
        value: snapshotDate
          ? `${snapshotDate}. The current text at ecfr.gov governs a filing.`
          : "The bundled snapshot date was not loaded. The current text at ecfr.gov governs a filing.",
      },
    ],
    conditions: [],
    flags: [],
  };

  for (const condition of conditions) {
    const years = yearsRated(condition, asOf);
    const protection = protectionRows(years, condition.percent);
    const dates = effectiveDateRows();
    const card: ConditionReview = {
      name: condition.name,
      diagnosticCode: condition.diagnosticCode || "not entered",
      currentPercent: condition.percent,
      supportedPercent: null,
      badge: "No comparison",
      finding: "No recent documented finding was used for a tier comparison.",
      citation: "",
      protection: protection.rows,
      effectiveDate: dates.rows,
      regulations: [...protection.quotes, ...dates.quotes],
      note: "",
    };
    const code = condition.diagnosticCode.trim();
    if (SPINE_CODES.has(code)) {
      const hit = findFlexion(records, asOf);
      if (!hit) {
        card.note = "No recent record in the last 2 years documents forward flexion of the thoracolumbar spine in degrees. No tier comparison was made.";
      } else {
        const tier = thoracolumbarTier(hit.degrees);
        card.supportedPercent = tier;
        card.finding = hit.quote;
        card.citation = `${hit.fileName}, ${hit.date}`;
        card.regulations.push({ cite: "38 CFR 4.71a", text: SPINE_QUOTE });
        if (tier > condition.percent) {
          card.badge = "Higher tier supported";
          card.note = `${HIGHER}: ${tier} percent. The recent documented flexion is ${hit.degrees} degrees.`;
        } else if (tier === condition.percent) {
          card.badge = "Current rating supported";
          card.note = `${CURRENT}. The recent documented flexion is ${hit.degrees} degrees, which matches the entered ${condition.percent} percent tier.`;
        } else {
          card.badge = "Caution";
          card.note = `${CAUTION}. The recent documented flexion is ${hit.degrees} degrees, which matches a ${tier} percent flexion tier, below the entered ${condition.percent} percent.`;
        }
      }
    } else {
      card.note = "This review compares documented thoracolumbar flexion only for diagnostic codes that use the 38 CFR 4.71a spine formula. No tier comparison was made for this code.";
    }
    review.conditions.push(card);
  }

  const joined = records.map((record) => record.text).join("\n");
  for (const condition of conditions) {
    const name = condition.name.trim();
    if (!name) continue;
    const secondary = new RegExp(`secondary to ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
    const quote = sentenceWith(joined, secondary);
    if (quote) {
      review.flags.push(`Secondary flag: a record states a condition is secondary to ${name}. Nexus evidence would need to document that link. Quote: ${quote}`);
    }
  }
  const work = sentenceWith(joined, /unable to (?:secure|maintain) (?:substantially gainful )?(?:employment|work)|unemployab/i);
  if (work) {
    review.flags.push(`TDIU flag: a record documents work limitation. 38 CFR 4.16 addresses total disability ratings based on unemployability. Quote: ${work}`);
  }
  return review;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function rowsHtml(rows: LabeledFact[]): string {
  return `<dl class="review-rows">${rows.map((row) => `<div><dt>${escapeHtml(row.label)}</dt><dd>${escapeHtml(row.value)}</dd></div>`).join("")}</dl>`;
}

export function renderIncreaseReview(review: IncreaseReview): string {
  const cards = review.conditions.map((card) => `
    <article class="review-card">
      <header>
        <h3>${escapeHtml(card.name)}</h3>
        <p class="review-badge">${escapeHtml(card.badge)}</p>
      </header>
      ${rowsHtml([
        { label: "Diagnostic code", value: card.diagnosticCode },
        { label: "Current rating", value: `${card.currentPercent}%` },
        { label: "Supported rating", value: card.supportedPercent === null ? "No comparison" : `${card.supportedPercent}%` },
        { label: "Documented finding", value: card.finding },
        { label: "Citation", value: card.citation || "None" },
      ])}
      <h4>Protection</h4>
      ${rowsHtml(card.protection)}
      <h4>Effective date</h4>
      ${rowsHtml(card.effectiveDate)}
      ${card.note ? `<p>${escapeHtml(card.note)}</p>` : ""}
      <details>
        <summary>Regulation text</summary>
        ${card.regulations.map((quote) => `<p><strong>${escapeHtml(quote.cite)}</strong> ${escapeHtml(quote.text)}</p>`).join("")}
      </details>
    </article>
  `).join("");
  const flags = review.flags.length
    ? `<section class="review-flags"><h3>Other documented flags</h3>${review.flags.map((flag) => `<p>${escapeHtml(flag)}</p>`).join("")}</section>`
    : "";
  return `
    <section class="increase-review" id="increase-report">
      <h2>Increase review</h2>
      ${rowsHtml(review.header)}
      ${cards}
      ${flags}
    </section>
  `;
}

export function formatIncreaseReview(review: IncreaseReview): string {
  const lines = ["Increase review", ""];
  for (const row of review.header) lines.push(`${row.label}: ${row.value}`);
  lines.push("");
  for (const card of review.conditions) {
    lines.push(card.name);
    lines.push(`Result: ${card.badge}`);
    lines.push(`Diagnostic code: ${card.diagnosticCode}`);
    lines.push(`Current rating: ${card.currentPercent}%`);
    lines.push(`Supported rating: ${card.supportedPercent === null ? "No comparison" : `${card.supportedPercent}%`}`);
    lines.push(`Documented finding: ${card.finding}`);
    lines.push(`Citation: ${card.citation || "None"}`);
    lines.push("Protection:");
    for (const row of card.protection) lines.push(`- ${row.label}: ${row.value}`);
    lines.push("Effective date:");
    for (const row of card.effectiveDate) lines.push(`- ${row.label}: ${row.value}`);
    if (card.note) lines.push(card.note);
    lines.push("Regulation text:");
    for (const quote of card.regulations) lines.push(`- ${quote.cite}: ${quote.text}`);
    lines.push("");
  }
  for (const flag of review.flags) lines.push(flag);
  return lines.join("\n").trim() + "\n";
}

export function reviewRatedConditions(
  conditions: RatedCondition[],
  records: RecordText[],
  asOf = new Date(),
  snapshotDate = "",
): string {
  const review = buildIncreaseReview(conditions, records, asOf, snapshotDate);
  return review ? formatIncreaseReview(review) : "";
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
