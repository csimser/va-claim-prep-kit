import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findSections, xmlToText, type RuleSnapshot } from "../src/rules/snapshot";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const snapshot = JSON.parse(
  readFileSync(join(root, "public/rules/snapshot.json"), "utf-8"),
) as RuleSnapshot;

describe("bundled Part 4 snapshot", () => {
  it("records the eCFR issue date and all sections", () => {
    expect(snapshot.issueDate).toBe("2026-08-27");
    expect(snapshot.sectionCount).toBe(110);
    expect(snapshot.sections).toHaveLength(110);
    expect(snapshot.sections.some((section) => section.id === "3.344")).toBe(true);
    expect(snapshot.sections.some((section) => section.id === "3.400")).toBe(true);
    expect(snapshot.sections.some((section) => section.id === "3.951")).toBe(true);
  });

  it("finds section 4.71a by id", () => {
    const hits = findSections(snapshot, "4.71a");
    expect(hits.some((section) => section.id === "4.71a")).toBe(true);
  });

  it("can read diagnostic code 5237 from the bundled section file", () => {
    const xml = readFileSync(join(root, "public/rules/sections/section-4.71a.xml"), "utf-8");
    const text = xmlToText(xml);
    expect(text).toContain("5237");
    expect(text.toLowerCase()).toContain("lumbosacral");
  });

  it("can read the bundled 20-year rating protection text", () => {
    const xml = readFileSync(join(root, "public/rules/sections/section-3.951.xml"), "utf-8");
    const text = xmlToText(xml);
    expect(text).toContain("20 or more years");
    expect(text).toContain("fraud");
  });
});
