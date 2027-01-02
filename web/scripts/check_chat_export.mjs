import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync, strFromU8 } from "fflate";
import puppeteer from "puppeteer-core";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "test_output");
const fixture = join(outDir, "fixture_chat.pdf");

mkdirSync(outDir, { recursive: true });
const built = spawnSync("python3", ["-c", `
import fitz
doc = fitz.open()
page = doc.new_page()
page.insert_text((72, 72), "Clinic note. Follow up in 6 weeks. " * 8)
doc.save(${JSON.stringify(fixture)})
`], { encoding: "utf-8" });
if (built.status !== 0) throw new Error(built.stderr || "fixture failed");

const server = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "4188"], {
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

try {
  await waitFor("http://127.0.0.1:4188/");
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    protocolTimeout: 180000,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(180000);
  const client = await page.target().createCDPSession();
  await client.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: outDir });
  await page.goto("http://127.0.0.1:4188/", { waitUntil: "networkidle0" });
  await page.click("#start");
  await page.waitForSelector("#understand");
  await page.$eval("#understand", (el) => {
    el.value = "I UNDERSTAND";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.click("#continue");
  await page.waitForSelector("#last");
  const values = {
    last: "Testerman", first: "Quinlan", middle: "Beauregard", dob: "06/07/1985",
    ssn: "123-45-6789", edipi: "9876543210", street: "742 Evergreen Ter",
    city: "Shelbyville", state: "OR", zip: "97477",
  };
  for (const [id, value] of Object.entries(values)) {
    await page.$eval(`#${id}`, (el, v) => { el.value = v; }, value);
  }
  await page.goto("http://127.0.0.1:4188/#/kit/redact", { waitUntil: "networkidle0" });
  await (await page.$("#picker")).uploadFile(fixture);
  await page.waitForFunction(() => document.body.innerText.includes("1 file selected"));
  await page.click("#redact");
  await page.waitForFunction(() => document.body.innerText.includes("Redaction finished"));
  await page.click("#checked");
  await page.goto("http://127.0.0.1:4188/#/kit/analysis", { waitUntil: "networkidle0" });
  await page.click("#export-chat");
  await page.waitForFunction(() => document.body.innerText.includes("chat batch"));
  await page.click(".download-chat");
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const zip = unzipSync(readFileSync(join(outDir, "chat-batch-1.zip")));
  const names = Object.keys(zip);
  if (!names.includes("PROMPT.txt") || !names.some((name) => name.includes("redacted") && name.endsWith(".pdf"))) {
    throw new Error("chat batch is missing the prompt or the redacted PDF");
  }
  if (names.includes("fixture_chat.pdf")) throw new Error("chat batch included the original file");
  const prompt = strFromU8(zip["PROMPT.txt"]);
  if (!prompt.includes("already redacted") || prompt.includes("Testerman")) {
    throw new Error("chat prompt is not filled safely");
  }
  console.log("CHAT_EXPORT_OK");
  await browser.close();
} finally {
  if (server.pid) {
    try { process.kill(-server.pid, "SIGTERM"); } catch { server.kill("SIGTERM"); }
  }
}
