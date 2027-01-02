import { describe, expect, it } from "vitest";
import { inventoryPrompt } from "../src/ai/prompt";
import {
  protectionFacts,
  reviewRatedConditions,
  yearsRated,
  type RatedCondition,
} from "../src/ai/increaseReview";

const asOf = new Date("2027-01-02T00:00:00Z");

const higher: RatedCondition = {
  name: "lumbosacral strain",
  diagnosticCode: "5237",
  percent: 10,
  effectiveDate: "2025-01-15",
  yearsRated: "",
};
const current: RatedCondition = {
  name: "lumbosacral strain",
  diagnosticCode: "5237",
  percent: 20,
  effectiveDate: "2024-03-01",
  yearsRated: "",
};
const weaker: RatedCondition = {
  name: "lumbosacral strain",
  diagnosticCode: "5237",
  percent: 40,
  effectiveDate: "2023-06-01",
  yearsRated: "",
};
const protectedRating: RatedCondition = {
  name: "lumbosacral strain",
  diagnosticCode: "5237",
  percent: 20,
  effectiveDate: "2005-06-01",
  yearsRated: "",
};

function note(date: string, flexion: number, extra = ""): { fileName: string; text: string } {
  return {
    fileName: "synthetic_recent_note.pdf",
    text: `Encounter ${date}. Lumbosacral strain. Forward flexion of the thoracolumbar spine ${flexion} degrees. ${extra}`,
  };
}

describe("increase review", () => {
  it("reports a higher tier, the current rating, and weaker recent evidence", () => {
    const higherText = reviewRatedConditions([higher], [note("2026-11-02", 50)], asOf, "2026-08-27");
    expect(higherText).toContain("Result: Higher tier supported");
    expect(higherText).toContain("Current rating: 10%");
    expect(higherText).toContain("Supported rating: 20%");
    expect(higherText).toContain("synthetic_recent_note.pdf, 2026-11-02");
    expect(higherText).toContain("Regulation text:");

    const currentText = reviewRatedConditions([current], [note("2026-10-12", 45)], asOf, "2026-08-27");
    expect(currentText).toContain("Result: Current rating supported");

    const weakerText = reviewRatedConditions([weaker], [note("2026-09-08", 70)], asOf, "2026-08-27");
    expect(weakerText).toContain("Result: Caution");
    expect(weakerText).toContain("VA can lower a rating");
  });

  it("states 20-year protection for a rating continued that long", () => {
    expect(yearsRated(protectedRating, asOf)).toBe(21);
    const text = reviewRatedConditions([protectedRating], [note("2026-11-02", 45)], asOf, "2026-08-27");
    expect(text).toContain("38 CFR 3.951(b)");
    expect(text).toContain("20 or more years");
    expect(protectionFacts(21, 20).join(" ")).toContain("38 CFR 3.957");
    expect(protectionFacts(21, 20).join(" ")).toContain("38 CFR 3.344(c)");
  });

  it("leaves the existing analysis prompt unchanged when no rated condition is entered", () => {
    expect(reviewRatedConditions([], [note("2026-11-02", 50)], asOf)).toBe("");
    const prompt = inventoryPrompt([{ name: "records_redacted.pdf", pages: 1 }]);
    expect(prompt).toContain("Step 1. Inventory only.");
    expect(prompt).not.toContain("Already rated conditions");
  });

  it("flags a documented secondary link and a documented work limit", () => {
    const text = reviewRatedConditions(
      [current],
      [note("2026-10-12", 45, "Radiculopathy is secondary to lumbosacral strain. The veteran is unable to maintain substantially gainful employment.")],
      asOf,
    );
    expect(text).toContain("Secondary flag");
    expect(text).toContain("TDIU flag");
    expect(text).toContain("38 CFR 3.400(o)(2)");
    expect(text).toContain("38 CFR 3.155(b)");
    expect(text).toContain("Snapshot date:");
  });
});
