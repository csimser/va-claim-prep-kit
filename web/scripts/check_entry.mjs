import { spawn } from "node:child_process";
import puppeteer from "puppeteer-core";

const server = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "4198"], {
  cwd: new URL("..", import.meta.url).pathname,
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
  await waitFor("http://127.0.0.1:4198/");
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:4198/", { waitUntil: "networkidle0" });
  const landing = await page.evaluate(() => document.body.innerText);
  if (!landing.includes("How it works") || !landing.includes("Start")) {
    throw new Error("landing page did not load");
  }
  await page.goto("http://127.0.0.1:4198/#/kit/identifiers", { waitUntil: "networkidle0" });
  await page.waitForSelector("#understand");
  const blocked = await page.$("#last");
  if (blocked) throw new Error("kit opened before the disclaimer was accepted");
  const disabled = await page.$eval("#continue", (el) => el.disabled);
  if (!disabled) throw new Error("Continue was enabled before I UNDERSTAND");
  await page.$eval("#understand", (el) => {
    el.value = "I UNDERSTAND";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const enabled = await page.$eval("#continue", (el) => !el.disabled);
  if (!enabled) throw new Error("Continue stayed disabled after I UNDERSTAND");
  await page.click("#continue");
  await page.waitForSelector("#last");
  console.log("ENTRY_OK");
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
