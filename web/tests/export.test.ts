import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { buildClaudeCodeZip } from "../src/export/zipExport";

describe("Claude Code zip export", () => {
  it("includes redacted files and prompts, and excludes originals", () => {
    const zip = buildClaudeCodeZip({
      redactedFiles: [{ name: "records_redacted.pdf", bytes: new Uint8Array([1, 2, 3]) }],
      originalNames: ["records.pdf"],
      claimAnalysis: "Knee strain documented.",
      examPrep: "Describe your worst days, not your best days.",
      context: "Branch: Navy",
      rulesDate: "2026-08-27",
    });
    const files = unzipSync(zip);
    const names = Object.keys(files);
    expect(names).toContain("redacted/records_redacted.pdf");
    expect(names).toContain("START_HERE.txt");
    expect(names).toContain("prompts/ANALYSIS_PROMPT.txt");
    expect(names).toContain("claim_analysis.md");
    expect(names.some((name) => name.includes("records.pdf") && !name.includes("redacted"))).toBe(false);
    const prompt = strFromU8(files["prompts/ANALYSIS_PROMPT.txt"]);
    expect(prompt).toContain("redacted/");
    expect(prompt).toContain("Branch: Navy");
    expect(prompt).not.toContain("originals/");
  });

  it("refuses a file that is not marked redacted", () => {
    expect(() =>
      buildClaudeCodeZip({
        redactedFiles: [{ name: "records.pdf", bytes: new Uint8Array([1]) }],
        originalNames: ["records.pdf"],
        claimAnalysis: "",
        examPrep: "",
        context: "",
        rulesDate: "",
      }),
    ).toThrow(/redacted/);
  });
});
