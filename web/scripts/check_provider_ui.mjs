import { spawn } from "node:child_process";
import puppeteer from "puppeteer-core";

const server = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "4191"], {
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
  await waitFor("http://127.0.0.1:4191/");
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:4191/", { waitUntil: "networkidle0" });
  await page.click("#start");
  await page.waitForSelector("#understand");
  await page.$eval("#understand", (el) => {
    el.value = "I UNDERSTAND";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.click("#continue");
  await page.waitForSelector("#last");
  await page.goto("http://127.0.0.1:4191/#/kit/analysis", { waitUntil: "networkidle0" });
  const text = await page.evaluate(() => document.body.innerText);
  if (!text.includes("Sign in with OpenRouter") || !text.includes("Paste an Anthropic key")) {
    throw new Error("choice screen did not load");
  }
  if (!text.includes("Beta") || !text.includes("Not yet tested with a live account. Anthropic is the tested option.")) {
    throw new Error("beta note missing");
  }
  if (!text.includes("Recommended") || !text.includes("How to get an Anthropic key")) {
    throw new Error("Anthropic guide missing");
  }
  if (!text.includes("Your key works like a credit card number.")) {
    throw new Error("key safety text missing");
  }
  await page.goto("http://127.0.0.1:4191/#/help", { waitUntil: "networkidle0" });
  const help = await page.evaluate(() => document.body.innerText);
  if (!help.includes("For the family member helping you")) throw new Error("helper guide missing");
  console.log("PROVIDER_UI_OK");
  await browser.close();
} finally {
  if (server.pid) {
    try { process.kill(-server.pid, "SIGTERM"); } catch { server.kill("SIGTERM"); }
  }
}
