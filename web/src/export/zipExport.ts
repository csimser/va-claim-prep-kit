import { strToU8, zipSync } from "fflate";

export type ExportInput = {
  redactedFiles: Array<{ name: string; bytes: Uint8Array }>;
  originalNames: string[];
  claimAnalysis: string;
  examPrep: string;
  context: string;
  rulesDate: string;
};

export function buildClaudeCodeZip(input: ExportInput): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  for (const file of input.redactedFiles) {
    if (!file.name.toLowerCase().endsWith(".pdf") || !file.name.includes("redacted")) {
      throw new Error("export accepts redacted PDF files only");
    }
    if (input.originalNames.includes(file.name)) {
      throw new Error("export refused an original file name");
    }
    files[`redacted/${file.name}`] = file.bytes;
  }

  const analysisPrompt = [
    "Use these redacted records with Claude Code.",
    "Records folder: redacted/",
    `Rating schedule snapshot date: ${input.rulesDate || "none"}`,
    "Do not use unredacted originals.",
    "If MY CONTEXT lists already rated conditions, compare recent documented evidence with the Part 4 criteria and use only these labels: Evidence supports a higher tier; Evidence supports the current rating; Caution: recent evidence looks weaker than the current rating. Do not say whether to file.",
    "",
    "MY CONTEXT:",
    input.context || "(none provided)",
  ].join("\n");

  files["START_HERE.txt"] = strToU8(
    [
      "VA Claim Prep Kit export",
      "",
      "This zip contains redacted PDFs and notes only.",
      "It does not contain original records.",
      "Open every redacted page before you share a file.",
      "This kit does not guarantee any rating or outcome.",
      "Work with an accredited VSO for filing.",
      "Veterans Crisis Line: 988, then press 1.",
      "",
      "1. Unzip this folder.",
      "2. Start Claude Code in the unzipped folder.",
      "3. Paste the text from prompts/ANALYSIS_PROMPT.txt.",
    ].join("\n"),
  );
  files["prompts/ANALYSIS_PROMPT.txt"] = strToU8(analysisPrompt);
  if (input.claimAnalysis) {
    files["claim_analysis.md"] = strToU8(input.claimAnalysis);
  }
  if (input.examPrep) {
    files["exam_prep.md"] = strToU8(input.examPrep);
  }
  return zipSync(files);
}

export function buildRedactedZip(
  files: Array<{ name: string; bytes: Uint8Array }>,
  originalNames: string[],
): Uint8Array {
  if (files.length === 0) throw new Error("no redacted files to download");
  const packed: Record<string, Uint8Array> = {};
  for (const file of files) {
    if (!file.name.toLowerCase().endsWith(".pdf") || !file.name.includes("redacted")) {
      throw new Error("download accepts redacted PDF files only");
    }
    if (originalNames.includes(file.name)) {
      throw new Error("download refused an original file name");
    }
    packed[file.name] = file.bytes;
  }
  return zipSync(packed);
}

export function zipEntryNames(bytes: Uint8Array): string[] {
  // Local file names are stored in the zip central directory as plain text.
  const text = new TextDecoder().decode(bytes);
  const names: string[] = [];
  const re = /(?:redacted\/[A-Za-z0-9._-]+\.pdf|START_HERE\.txt|prompts\/ANALYSIS_PROMPT\.txt|claim_analysis\.md|exam_prep\.md)/g;
  for (const match of text.matchAll(re)) names.push(match[0]);
  return [...new Set(names)];
}
