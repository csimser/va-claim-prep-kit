import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "test_output");
mkdirSync(outDir, { recursive: true });

const result = spawnSync("npx", ["vitest", "run", "tests/boxCover.test.ts"], {
  cwd: root,
  encoding: "utf-8",
  stdio: "inherit",
});
if (result.status !== 0) process.exit(result.status ?? 1);
console.log("BOX_COVER_OK");
