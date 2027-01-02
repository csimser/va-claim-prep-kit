import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = join(root, "test_output", "fixture_theme.pdf");
const artifacts = "/opt/cursor/artifacts";
mkdirSync(artifacts, { recursive: true });
mkdirSync(join(root, "test_output"), { recursive: true });

const built = await new Promise((resolve, reject) => {
  const child = spawn("python3", ["-c", `
import sys
from pathlib import Path
sys.path.insert(0, str(Path(${JSON.stringify(root)}).resolve().parents[0]))
import test_redact as tr
import redact
fitz, *_ = redact.load_deps()
tr.build_text_pdf(fitz, tr.build_cases()[:1], ${JSON.stringify(fixture)})
print("ok")
`], { cwd: root });
  let err = "";
  child.stderr.on("data", (chunk) => { err += chunk; });
  child.on("exit", (code) => code === 0 ? resolve() : reject(new Error(err || "fixture failed")));
});
void built;

const server = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "4196"], {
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

async function fill(page) {
  await page.$eval("#understand", (el) => {
    el.value = "I UNDERSTAND";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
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
    await page.$eval(`#${id}`, (el, v) => { el.value = v; }, value);
  }
}

try {
  await waitFor("http://127.0.0.1:4196/");
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    protocolTimeout: 180000,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  for (const theme of ["a", "b", "c", "d"]) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    page.setDefaultTimeout(180000);
    await page.goto(`http://127.0.0.1:4196/?theme=${theme}`, { waitUntil: "networkidle0" });
    await page.waitForSelector("#picker");
    await page.screenshot({ path: join(artifacts, `theme-${theme}-start.png`) });

    await fill(page);
    await (await page.$("#picker")).uploadFile(fixture);
    await page.waitForFunction(() => document.body.innerText.includes("1 file selected"));
    await page.click("#redact");
    await page.waitForFunction(() => document.body.innerText.includes("Redaction finished"));
    await page.$eval("#page-stage", (el) => el.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: join(artifacts, `theme-${theme}-review.png`) });

    await page.evaluate(() => {
      const heading = [...document.querySelectorAll("h2")].find((el) => el.textContent === "Analysis");
      heading?.scrollIntoView({ block: "start" });
    });
    await page.screenshot({ path: join(artifacts, `theme-${theme}-analysis.png`) });
    await page.close();
  }
  await browser.close();
  console.log("THEME_SHOTS_OK");
} finally {
  if (server.pid) {
    try { process.kill(-server.pid, "SIGTERM"); } catch { server.kill("SIGTERM"); }
  }
}
