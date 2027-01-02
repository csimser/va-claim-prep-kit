import { describe, expect, it } from "vitest";
import { buildTargets, norm, scanWords, tokenize } from "../src/engine";
import {
  EMAIL_FILLER,
  FILLER,
  FIXTURE_IDENTITY,
  buildCases,
} from "../src/fixtures";

function coveredText(line: string, hits: ReturnType<typeof scanWords>): string[] {
  const words = tokenize(line);
  const boxed = new Set<number>();
  for (const [rect] of hits) {
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (Math.abs(w[0] - rect[0]) < 0.01 && Math.abs(w[2] - rect[2]) < 0.01) {
        boxed.add(i);
      }
    }
  }
  return [...boxed].sort((a, b) => a - b).map((i) => words[i][4]);
}

describe("matcher fixture suite", () => {
  const cases = buildCases();
  const targets = buildTargets(FIXTURE_IDENTITY);

  it("has 109 synthetic cases", () => {
    expect(cases).toHaveLength(109);
  });

  it("catches every fixture secret", () => {
    const misses: string[] = [];
    for (const [group, desc, line, secret] of cases) {
      const hits = scanWords(tokenize(line), targets);
      const boxed = coveredText(line, hits);
      const boxedKey = norm(boxed.join(""));
      const need = norm(secret);
      if (!need || !boxedKey.includes(need)) {
        misses.push(`[${group}] ${desc} line=${line} boxed=${boxed.join(",")}`);
      }
    }
    expect(misses).toEqual([]);
  });

  it("does not redact clinical filler lines", () => {
    const bad: string[] = [];
    for (const line of [...FILLER, ...EMAIL_FILLER]) {
      const hits = scanWords(tokenize(line), targets);
      if (hits.length) bad.push(line);
    }
    expect(bad).toEqual([]);
  });
});

describe("common-word surname Gray", () => {
  const surnameUses: Array<[string, boolean]> = [
    ["Mr. Gray was seen in clinic today.", true],
    ["Patient Gray, Quinlan reports improvement.", true],
    ["GRAY, QUINLAN B", true],
  ];
  const clinicalUses = [
    "Diffuse gray matter volume loss noted on MRI.",
    "This finding falls in a gray area diagnostically.",
    "Skin appears grayish and diaphoretic.",
    "X-ray of the lumbar spine was unremarkable.",
    "Periventricular gray matter signal change.",
  ];

  it("matches the Python default mode results", () => {
    const targets = buildTargets({
      ...FIXTURE_IDENTITY,
      last: "Gray",
      commonWordMode: "all",
    });
    const caught = surnameUses.filter(
      ([line, want]) => Boolean(scanWords(tokenize(line), targets).length) === want,
    ).length;
    const damaged = clinicalUses.filter(
      (line) => scanWords(tokenize(line), targets).length > 0,
    );
    expect(caught).toBe(3);
    expect(damaged).toEqual([
      "Diffuse gray matter volume loss noted on MRI.",
      "This finding falls in a gray area diagnostically.",
      "Periventricular gray matter signal change.",
    ]);
    const grayArea = scanWords(
      tokenize("This finding falls in a gray area diagnostically."),
      targets,
    );
    expect(coveredText("This finding falls in a gray area diagnostically.", grayArea)).toEqual([
      "a",
      "gray",
    ]);
  });

  it("matches the Python capitalized-only mode results", () => {
    const targets = buildTargets({
      ...FIXTURE_IDENTITY,
      last: "Gray",
      commonWordMode: "capitalized",
    });
    const caught = surnameUses.filter(
      ([line, want]) => Boolean(scanWords(tokenize(line), targets).length) === want,
    ).length;
    const damaged = clinicalUses.filter(
      (line) => scanWords(tokenize(line), targets).length > 0,
    );
    expect(caught).toBe(3);
    expect(damaged).toEqual([]);
  });
});
