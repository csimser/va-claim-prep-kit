import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "test_output");
const fixturePath = join(outDir, "fixture_scan.pdf");
const redactedPath = join(outDir, "fixture_scan_redacted.pdf");
const reportPath = join(outDir, "ocr_measure.json");

function run(cmd, args, cwd = root) {
  const result = spawnSync(cmd, args, { cwd, encoding: "utf-8" });
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(" ")}\n${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

function waitForServer(url, tries = 50) {
  return new Promise((resolve, reject) => {
    const tick = async (left) => {
      try {
        const res = await fetch(url);
        if (res.ok) {
          resolve();
          return;
        }
      } catch {
        // retry
      }
      if (left <= 0) {
        reject(new Error(`server did not start: ${url}`));
        return;
      }
      setTimeout(() => tick(left - 1), 200);
    };
    tick(tries);
  });
}

mkdirSync(outDir, { recursive: true });
run("python3", ["scripts/build_scan_fixture.py", fixturePath]);
mkdirSync(join(root, "public", "fixtures"), { recursive: true });
writeFileSync(join(root, "public", "fixtures", "fixture_scan.pdf"), readFileSync(fixturePath));

const vite = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "4177"], {
  cwd: root,
  stdio: "pipe",
});

try {
  await waitForServer("http://127.0.0.1:4177/scripts/ocr-harness.html");
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    protocolTimeout: 0,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(0);
  page.on("console", (msg) => console.log("chrome:", msg.text()));
  await page.goto("http://127.0.0.1:4177/scripts/ocr-harness.html", { waitUntil: "networkidle0" });
  const result = await page.evaluate(async () => window.runOcrFixture("/fixtures/fixture_scan.pdf"));
  await browser.close();
  if (!result.ok) throw new Error(result.error || "OCR harness failed");
  writeFileSync(redactedPath, Buffer.from(result.pdfBase64, "base64"));

  const scored = run("python3", ["scripts/score_ocr_output.py", redactedPath]);
  const report = JSON.parse(scored);
  report.tesseractJs = result.tesseractJs;
  report.traineddata = "eng 4.0.0_best_int";
  report.chrome = "headless over HTTP";
  report.hits = result.hits;
  report.hasTextLayer = result.hasTextLayer;
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  if (report.hasTextLayer) process.exit(1);
} finally {
  vite.kill("SIGTERM");
}
