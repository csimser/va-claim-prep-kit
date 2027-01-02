import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { buildTargets, scanWords, tokenize } from "../src/engine";
import { EMAIL_FILLER, FILLER, FIXTURE_IDENTITY, buildCases } from "../src/fixtures";

function boxed(line: string, targets: ReturnType<typeof buildTargets>): string[] {
  const words = tokenize(line);
  const hits = scanWords(words, targets);
  const out: string[] = [];
  const seen = new Set<number>();
  for (const [rect] of hits) {
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (Math.abs(w[0] - rect[0]) < 0.01 && Math.abs(w[2] - rect[2]) < 0.01 && !seen.has(i)) {
        seen.add(i);
        out.push(w[4]);
      }
    }
  }
  return out;
}

function compare(
  mismatches: string[],
  label: string,
  line: string,
  tsBoxed: string[],
  pyBoxed: string[],
): void {
  if (JSON.stringify(tsBoxed) !== JSON.stringify(pyBoxed)) {
    mismatches.push(`${label} ${line}: ts=${tsBoxed.join(",")} py=${pyBoxed.join(",")}`);
  }
}

describe("Python and TypeScript matcher parity", () => {
  it("boxes the same tokens on fixture, filler, and Gray lines", () => {
    const py = spawnSync("python3", ["scripts/dump_python_matcher.py"], {
      cwd: new URL("..", import.meta.url).pathname,
      encoding: "utf-8",
    });
    expect(py.status, py.stderr || py.stdout).toBe(0);
    const python = JSON.parse(py.stdout);
    const targets = buildTargets(FIXTURE_IDENTITY);
    const mismatches: string[] = [];
    const tsCases = buildCases();

    expect(tsCases).toHaveLength(python.cases.length);
    for (let i = 0; i < tsCases.length; i++) {
      const [group, desc, line] = tsCases[i];
      compare(mismatches, `[${group}] ${desc}`, line, boxed(line, targets), python.cases[i].boxed);
    }
    const fillerLines = [...FILLER, ...EMAIL_FILLER];
    for (let i = 0; i < fillerLines.length; i++) {
      compare(mismatches, "filler", fillerLines[i], boxed(fillerLines[i], targets), python.filler[i].boxed);
    }

    const grayModes: Array<["all" | "capitalized", string]> = [
      ["all", "redact every occurrence"],
      ["capitalized", "only capitalized"],
    ];
    for (const [mode, pyMode] of grayModes) {
      const grayTargets = buildTargets({
        ...FIXTURE_IDENTITY,
        last: "Gray",
        commonWordMode: mode,
      });
      for (const row of python.gray[pyMode].surname) {
        compare(mismatches, `gray ${pyMode} surname`, row.line, boxed(row.line, grayTargets), row.boxed);
      }
      for (const row of python.gray[pyMode].clinical) {
        compare(mismatches, `gray ${pyMode} clinical`, row.line, boxed(row.line, grayTargets), row.boxed);
      }
    }

    expect(mismatches).toEqual([]);
  });
});
