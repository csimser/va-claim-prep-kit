import { spawn } from "node:child_process";
import puppeteer from "puppeteer-core";

const server = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "4196"], {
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
  await waitFor("http://127.0.0.1:4196/");
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:4196/", { waitUntil: "networkidle0" });
  await page.click("#start");
  await page.waitForSelector("#understand");
  await page.$eval("#understand", (el) => {
    el.value = "I UNDERSTAND";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.click("#continue");
  await page.waitForSelector("#last");
  await page.goto("http://127.0.0.1:4196/#/kit/analysis", { waitUntil: "networkidle0" });
  const locked = await page.evaluate(() => ({
    text: document.getElementById("exam-locked")?.textContent || "",
    start: Boolean(document.getElementById("exam-start")),
    answer: Boolean(document.getElementById("exam-answer")),
    send: Boolean(document.getElementById("exam-continue")),
    result: Boolean(document.getElementById("exam-result")),
  }));
  if (!locked.text.includes("Exam prep opens after your claim analysis is done.")) {
    throw new Error("exam prep locked message is missing");
  }
  if (locked.start || locked.answer || locked.send || locked.result) {
    throw new Error("exam prep controls were visible before analysis");
  }
  console.log("EXAM_PREP_UI_OK");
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
