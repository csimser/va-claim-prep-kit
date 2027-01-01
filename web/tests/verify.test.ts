import { describe, expect, it } from "vitest";
import { analysisUnlocked, pageKey } from "../src/verify/state";

describe("verification lock", () => {
  const pages = [
    { fileId: "a", pageIndex: 0 },
    { fileId: "a", pageIndex: 1 },
  ];

  it("keeps analysis locked until every page is checked", () => {
    expect(analysisUnlocked(pages, new Set())).toBe(false);
    expect(analysisUnlocked(pages, new Set([pageKey("a", 0)]))).toBe(false);
    expect(analysisUnlocked(pages, new Set([pageKey("a", 0), pageKey("a", 1)]))).toBe(true);
  });

  it("keeps analysis locked when there are no pages", () => {
    expect(analysisUnlocked([], new Set())).toBe(false);
  });
});
