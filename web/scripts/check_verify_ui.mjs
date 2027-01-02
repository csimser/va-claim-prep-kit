import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "test_output");
const fixturePath = join(outDir, "fixture_ui.pdf");

function run(cmd, args) {
  const result = spawnSync(cmd, args, { cwd: root, encoding: "utf-8" });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
}

function waitForServer(url, tries = 50) {
  return new Promise((resolve, reject) => {
    const tick = async (left) => {
      try {
        const res = await fetch(url);
        if (res.ok) return resolve();
      } catch {
        // retry
      }
      if (left <= 0) return reject(new Error(`server did not start: ${url}`));
      setTimeout(() => tick(left - 1), 200);
    };
    tick(tries);
  });
}

mkdirSync(outDir, { recursive: true });
run("python3", ["-c", `
import sys
from pathlib import Path
sys.path.insert(0, str(Path(${JSON.stringify(root)}).resolve().parents[0]))
import test_redact as tr
import redact
fitz, *_ = redact.load_deps()
tr.build_text_pdf(fitz, tr.build_cases()[:2], ${JSON.stringify(fixturePath)})
`]);

const vite = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "4178"], {
  cwd: root,
  stdio: "ignore",
  detached: true,
});

try {
  await waitForServer("http://127.0.0.1:4178/");
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    protocolTimeout: 120000,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:4178/", { waitUntil: "networkidle0" });
  await page.click("#start");
  await page.waitForSelector("#understand");
  await page.$eval("#understand", (el) => {
    el.value = "I UNDERSTAND";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.click("#continue");
  await page.waitForSelector("#last");
  await page.goto("http://127.0.0.1:4178/#/kit/analysis", { waitUntil: "networkidle0" });
  const lockedBefore = await page.$eval("#analyze", (el) => el.disabled);
  if (!lockedBefore) throw new Error("analysis was unlocked before any pages were checked");
  await page.goto("http://127.0.0.1:4178/#/kit/identifiers", { waitUntil: "networkidle0" });
  const values = {
    last: "Testerman",
    first: "Quinlan",
    middle: "Beauregard",
    dob: "06/07/1985",
    ssn: "123-45-6789",
    edipi: "9876543210",
    street: "742 Evergreen Ter",
    city: "Shelbyville",
    state: "OR",
    zip: "97477",
  };
  for (const [id, value] of Object.entries(values)) {
    await page.$eval(`#${id}`, (el, v) => {
      el.value = v;
    }, value);
  }
  await page.goto("http://127.0.0.1:4178/#/kit/redact", { waitUntil: "networkidle0" });
  const input = await page.$("#picker");
  await input.uploadFile(fixturePath);
  await page.waitForFunction(() => document.body.innerText.includes("1 file selected"));
  await page.click("#redact");
  await page.waitForFunction(
    () => document.body.innerText.includes("Redaction finished"),
    { timeout: 120000 },
  );

  await page.goto("http://127.0.0.1:4178/#/kit/analysis", { waitUntil: "networkidle0" });
  const lockedAfterRedact = await page.$eval("#analyze", (el) => el.disabled);
  if (!lockedAfterRedact) throw new Error("analysis unlocked before pages were checked");

  await page.goto("http://127.0.0.1:4178/#/kit/review", { waitUntil: "networkidle0" });
  await page.click("#checked");
  await page.goto("http://127.0.0.1:4178/#/kit/analysis", { waitUntil: "networkidle0" });
  const lockedAfterOne = await page.$eval("#analyze", (el) => el.disabled);
  if (!lockedAfterOne) throw new Error("analysis unlocked after only one page was checked");

  await page.goto("http://127.0.0.1:4178/#/kit/review", { waitUntil: "networkidle0" });
  await page.click("#next");
  await page.click("#checked");
  await page.goto("http://127.0.0.1:4178/#/kit/analysis", { waitUntil: "networkidle0" });
  const unlocked = await page.$eval("#analyze", (el) => !el.disabled);
  if (!unlocked) throw new Error("analysis stayed locked after every page was checked");

  await browser.close();
  writeFileSync(join(outDir, "verify_ui.json"), JSON.stringify({ ok: true, pages: 2 }) + "\n");
  console.log("VERIFY_UI_OK");
} finally {
  if (vite.pid) {
    try {
      process.kill(-vite.pid, "SIGTERM");
    } catch {
      vite.kill("SIGTERM");
    }
  }
}
