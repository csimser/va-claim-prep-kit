import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "test_output");
const boxPdf = join(outDir, "fixture_manual_box.pdf");
const fileA = join(outDir, "fixture_everywhere_a.pdf");
const fileB = join(outDir, "fixture_everywhere_b.pdf");
const TERM = "NightingaleClinic";

function run(cmd, args) {
  const result = spawnSync(cmd, args, { cwd: root, encoding: "utf-8" });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || `${cmd} failed`);
  return result.stdout;
}

function ocrPdf(pdfPath) {
  return run("python3", ["-c", `
import sys
import pymupdf as fitz
import subprocess
from pathlib import Path
doc = fitz.open(${JSON.stringify(pdfPath)})
text = []
for i, page in enumerate(doc):
    if page.get_text().strip():
        raise SystemExit("text layer remains on page %d" % (i + 1))
    pix = page.get_pixmap(dpi=200)
    png = Path(${JSON.stringify(outDir)}) / ("manual_ocr_%d.png" % i)
    pix.save(png)
    ocr = subprocess.check_output(["tesseract", str(png), "stdout"], text=True, stderr=subprocess.DEVNULL)
    text.append(ocr)
print("\\n".join(text))
`]);
}

mkdirSync(outDir, { recursive: true });
const placement = run("python3", ["-c", `
import pymupdf as fitz
term = ${JSON.stringify(TERM)}
def write(path, label):
    doc = fitz.open()
    page = doc.new_page(width=612, height=792)
    page.insert_text((72, 120), "Clinic note for review.", fontsize=14)
    page.insert_text((72, 200), term, fontsize=18)
    page.insert_text((72, 280), "Follow up in 6 weeks.", fontsize=14)
    # pad the text layer so the page is treated as a text page
    page.insert_text((72, 340), "Patient reports improved sleep and walks daily without a cane. " * 3, fontsize=11)
    doc.save(path)
    rect = page.search_for(term)[0]
    print("%s %.4f %.4f %.4f %.4f" % (label, rect.x0 / 612, rect.y0 / 792, rect.x1 / 612, rect.y1 / 792))
write(${JSON.stringify(boxPdf)}, "box")
write(${JSON.stringify(fileA)}, "a")
write(${JSON.stringify(fileB)}, "b")
`]);
const boxLine = placement.trim().split("\n").find((line) => line.startsWith("box "));
const [, x0, y0, x1, y1] = boxLine.split(" ").map(Number);

const server = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "4194"], {
  cwd: root,
  stdio: "ignore",
  detached: true,
});

async function waitFor(url) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("dev server did not start");
}

async function fillIdentity(page) {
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
}

try {
  await waitFor("http://127.0.0.1:4194/");
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    protocolTimeout: 180000,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 1800 });
  page.setDefaultTimeout(180000);
  const client = await page.target().createCDPSession();
  await client.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: outDir });

  await page.goto("http://127.0.0.1:4194/", { waitUntil: "networkidle0" });
  await fillIdentity(page);
  await page.goto("http://127.0.0.1:4194/#/kit/redact", { waitUntil: "networkidle0" });
  await (await page.$("#picker")).uploadFile(boxPdf);
  await page.waitForFunction(() => document.body.innerText.includes("1 file selected"));
  await page.click("#redact");
  await page.waitForFunction(() => document.body.innerText.includes("Redaction finished"));

  await page.$eval("#page-stage", (el) => el.scrollIntoView());
  const stage = await page.$("#page-stage");
  const rect = await stage.boundingBox();
  const pad = 4;
  await page.mouse.move(rect.x + x0 * rect.width - pad, rect.y + y0 * rect.height - pad);
  await page.mouse.down();
  await page.mouse.move(rect.x + x1 * rect.width + pad, rect.y + y1 * rect.height + pad);
  await page.mouse.up();
  await page.waitForFunction(() => document.body.innerText.includes("Black box added"));
  const checked = await page.$eval("#checked", (el) => el.checked);
  if (checked) throw new Error("page stayed checked after a new box");
  await page.goto("http://127.0.0.1:4194/#/kit/analysis", { waitUntil: "networkidle0" });
  const analyzeDisabled = await page.$eval("#analyze", (el) => el.disabled);
  if (!analyzeDisabled) throw new Error("analysis unlocked before the page was checked again");
  await page.goto("http://127.0.0.1:4194/#/kit/review", { waitUntil: "networkidle0" });
  await page.click("#checked");
  await page.goto("http://127.0.0.1:4194/#/kit/download", { waitUntil: "networkidle0" });
  await page.click(".download-one");
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const downloaded = join(outDir, "fixture_manual_box_redacted.pdf");
  const text = ocrPdf(downloaded);
  if (text.toLowerCase().includes(TERM.toLowerCase())) {
    throw new Error("manual box left the fixture string readable");
  }

  await page.goto("http://127.0.0.1:4194/", { waitUntil: "networkidle0" });
  await fillIdentity(page);
  await page.goto("http://127.0.0.1:4194/#/kit/redact", { waitUntil: "networkidle0" });
  await (await page.$("#picker")).uploadFile(fileA, fileB);
  await page.waitForFunction(() => document.body.innerText.includes("2 files selected"));
  await page.click("#redact");
  await page.waitForFunction(() => document.body.innerText.includes("Redaction finished"));
  await page.$eval("#extra-term", (el, value) => {
    el.value = value;
  }, TERM);
  await page.click("#redact-everywhere");
  await page.waitForFunction(() => document.body.innerText.includes("redacted everywhere"));
  const stillChecked = await page.$eval("#checked", (el) => el.checked);
  if (stillChecked) throw new Error("changed pages were not sent back to review");
  await page.click("#checked");
  await page.click("#next");
  await page.click("#checked");
  await page.goto("http://127.0.0.1:4194/#/kit/download", { waitUntil: "networkidle0" });
  await page.$$eval(".download-one", (buttons) => {
    const match = buttons.find((button) => button.parentElement?.textContent?.includes("fixture_everywhere_b_redacted.pdf"));
    match?.click();
  });
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const second = ocrPdf(join(outDir, "fixture_everywhere_b_redacted.pdf"));
  await page.goto("http://127.0.0.1:4194/#/kit/download", { waitUntil: "networkidle0" });
  await page.$$eval(".download-one", (buttons) => {
    const match = buttons.find((button) => button.parentElement?.textContent?.includes("fixture_everywhere_a_redacted.pdf"));
    match?.click();
  });
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const first = ocrPdf(join(outDir, "fixture_everywhere_a_redacted.pdf"));
  if (first.toLowerCase().includes(TERM.toLowerCase()) || second.toLowerCase().includes(TERM.toLowerCase())) {
    throw new Error("redact everywhere left the term in an output file");
  }
  console.log("MANUAL_REDACT_OK");
  await browser.close();
} finally {
  if (server.pid) {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      server.kill("SIGTERM");
    }
  }
}
