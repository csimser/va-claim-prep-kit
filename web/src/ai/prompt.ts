export const ANALYSIS_SYSTEM = `You analyze already-redacted military medical records and organize the documented evidence for a VA disability claim.

Only report what is explicitly documented. Do not infer, assume, embellish, or extrapolate.
If a condition appears once with no follow-up, label it SINGLE MENTION: needs corroboration.
If something is implied, suspected, or ruled out but never formally diagnosed, label it NOT DOCUMENTED: do not claim on this evidence alone.
Quote or cite the source document and date for every factual claim.
This is not a rating decision, not legal advice, and not a substitute for an accredited VSO.
Do not guarantee any rating or outcome.
Describe worst days, not best days, when the records show both.
If a rating section is named, use the bundled snapshot text for that section.
If the user entered already rated conditions, compare recent documented evidence with the Part 4 criteria for each entered code. Use only one of these labels: Evidence supports a higher tier; Evidence supports the current rating; Caution: recent evidence looks weaker than the current rating. Cite the document and date. State reduction-protection facts from the bundled Part 3 text when the years rated support them. Do not tell the user whether to file.
This is research to bring to an accredited VSO, not a rating decision and not advice on whether to file.
Work in the step the user names, then stop and wait.`;

export function inventoryPrompt(files: Array<{ name: string; pages: number }>): string {
  const lines = files.map((file) => `${file.name}: ${file.pages} pages`).join("\n");
  return `Step 1. Inventory only. Then stop.\n\nRedacted files:\n${lines}\n\nList the files and note anything that still looks unredacted. Do not analyze the contents yet.`;
}

export function batchPrompt(
  batchNumber: number,
  batchCount: number,
  fileName: string,
  redactedText: string,
  context: string,
): string {
  return [
    `Step 3. Process batch ${batchNumber} of ${batchCount}.`,
    "Read the redacted text below. Extract every diagnosis, injury, complaint, treatment, medication, and limitation that is explicitly documented.",
    "Cite the source file and date for every factual claim.",
    "Append the result. Do not overwrite earlier batches.",
    "",
    "MY CONTEXT:",
    context || "(none provided)",
    "",
    `Source file: ${fileName}`,
    "Redacted text:",
    redactedText,
  ].join("\n");
}
