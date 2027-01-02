import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = join(root, "test_output", "fixture_offline_scan.pdf");

function run(cmd, args) {
  const result = spawnSync(cmd, args, { cwd: root, encoding: "utf-8" });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
}

mkdirSync(join(root, "test_output"), { recursive: true });
run("npm", ["run", "build"]);
run("python3", ["-c", `
import sys
from pathlib import Path
sys.path.insert(0, str(Path(${JSON.stringify(root)}).resolve().parents[0]))
import test_redact as tr
import redact
fitz, _p, Image, ImageDraw, _h = redact.load_deps()
tr.build_scan_pdf(fitz, Image, ImageDraw, tr.build_cases()[:1], ${JSON.stringify(fixture)})
`]);

const server = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", "4191"], {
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
  throw new Error("preview server did not start");
}

try {
  await waitFor("http://127.0.0.1:4191/");
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    protocolTimeout: 180000,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(180000);
  await page.goto("http://127.0.0.1:4191/", { waitUntil: "networkidle0" });
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg.active);
  });
  await page.reload({ waitUntil: "networkidle0" });

  const client = await page.target().createCDPSession();
  await client.send("Network.enable");
  await client.send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#start");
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
  await page.goto("http://127.0.0.1:4191/#/kit/redact", { waitUntil: "domcontentloaded" });
  const input = await page.$("#picker");
  await input.uploadFile(fixture);
  await page.waitForFunction(() => document.body.innerText.includes("1 file selected"));
  await page.click("#redact");
  await page.waitForFunction(
    () => document.body.innerText.includes("Redaction finished"),
    { timeout: 180000 },
  );
  const text = await page.evaluate(() => document.body.innerText);
  if (!text.includes("page 1 of 1")) throw new Error("offline OCR redaction did not finish a page");
  console.log("OFFLINE_PWA_OK");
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
