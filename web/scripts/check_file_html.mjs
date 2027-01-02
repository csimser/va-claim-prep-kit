import { spawnSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = join(root, "test_output", "va-claim-prep.html");
const fixture = join(root, "test_output", "fixture_file_scan.pdf");

function run(cmd, args) {
  const result = spawnSync(cmd, args, { cwd: root, encoding: "utf-8" });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || `${cmd} failed`);
  if (result.stdout) process.stdout.write(result.stdout);
}

mkdirSync(join(root, "test_output"), { recursive: true });
run("node", ["scripts/build_single_html.mjs"]);
run("python3", ["-c", `
import sys
from pathlib import Path
sys.path.insert(0, str(Path(${JSON.stringify(root)}).resolve().parents[0]))
import test_redact as tr
import redact
fitz, _p, Image, ImageDraw, _h = redact.load_deps()
tr.build_scan_pdf(fitz, Image, ImageDraw, tr.build_cases()[:1], ${JSON.stringify(fixture)})
`]);

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  protocolTimeout: 180000,
  args: ["--no-sandbox", "--disable-gpu"],
});
const page = await browser.newPage();
page.setDefaultTimeout(180000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text().slice(0, 240));
});
await page.goto(pathToFileURL(html).href, { waitUntil: "load" });
try {
  await page.waitForSelector("#start", { timeout: 15000 });
} catch (error) {
  console.log("FILE_HTML_BLOCKED", errors.join(" | ") || String(error));
  console.log("FILE_HTML_SIZE", statSync(html).size);
  await browser.close();
  process.exit(2);
}

await page.click("#start");
await page.waitForSelector("#understand");
await page.$eval("#understand", (el) => {
  el.value = "I UNDERSTAND";
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
await page.click("#continue");
await page.waitForSelector("#last");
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
await page.evaluate(() => { location.hash = "#/kit/redact"; });
await page.waitForSelector("#picker");
const input = await page.$("#picker");
await input.uploadFile(fixture);
await page.waitForFunction(() => document.body.innerText.includes("1 file selected"));
await page.click("#redact");
try {
  await page.waitForFunction(
    () => document.body.innerText.includes("Redaction finished") || document.body.innerText.includes("failed") || document.body.innerText.includes("error"),
    { timeout: 180000 },
  );
} catch (error) {
  console.log("FILE_HTML_TIMEOUT", errors.join(" | "));
  console.log("FILE_HTML_SIZE", statSync(html).size);
  await browser.close();
  process.exit(2);
}
const text = await page.evaluate(() => document.body.innerText);
console.log("FILE_HTML_SIZE", statSync(html).size);
if (!text.includes("Redaction finished") || !text.includes("page 1 of 1")) {
  console.log("FILE_HTML_FAILED", text.slice(0, 500), errors.join(" | "));
  await browser.close();
  process.exit(2);
}
console.log("FILE_HTML_OK");
await browser.close();
