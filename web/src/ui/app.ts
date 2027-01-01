import * as pdfjs from "pdfjs-dist";
import { buildTargets, type IdentifierInput } from "../engine";
import { COMMON_WORD_NAMES } from "../engine/constants";
import { norm } from "../engine/normalize";
import { createOcrEngine, type OcrEngine } from "../ocr/recognize";
import { createBrowserCanvas } from "../pdf/browserCanvas";
import { loadPdf, redactPdfToImages } from "../pdf/redactPdf";
import { analysisUnlocked, pageKey, type PageRef } from "../verify/state";
import { loadSnapshot, searchSnapshot, type RuleSnapshot } from "../rules/snapshot";
import { createBrowserClient } from "../ai/client";
import { estimateAnalysisCost } from "../ai/cost";
import { getApiKey, setApiKey } from "../ai/keyStore";
import { DEFAULT_MODEL } from "../ai/model";
import { redactPlainText } from "../ai/redactedText";
import { loadAnalysisState, type AnalysisState } from "../ai/resume";
import { runInventory, runNextBatch } from "../ai/runAnalysis";
import { continueExamPrep, startExamPrep } from "../ai/examPrep";
import { buildClaudeCodeZip } from "../export/zipExport";

const embeddedPdfWorker = (globalThis as { __PDF_WORKER_SRC__?: string }).__PDF_WORKER_SRC__;
if (embeddedPdfWorker && location.protocol === "file:") {
  pdfjs.GlobalWorkerOptions.workerPort = new Worker(embeddedPdfWorker, { type: "module" });
} else {
  pdfjs.GlobalWorkerOptions.workerSrc =
    embeddedPdfWorker ||
    new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
}

const PAGE_WARN = 300;

type OutputFile = {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  pageImages: string[];
  redactedText: string;
};

const state = {
  understood: false,
  understandText: "",
  zoom: 1,
  commonWordMode: "all" as "all" | "capitalized" | "skip",
  commonWordChosen: false,
  pendingCommonWord: "",
  files: [] as File[],
  outputs: [] as OutputFile[],
  checked: new Set<string>(),
  current: 0,
  busy: false,
  message: "",
  rules: null as RuleSnapshot | null,
  rulesQuery: "",
  rulesResult: "",
  apiKey: "",
  persistKey: false,
  context: "",
  analysis: null as AnalysisState | null,
  inventory: "",
  estimateText: "",
  examPrep: "",
  examAnswer: "",
  identifiers: {
    last: "",
    first: "",
    middle: "",
    dob: "",
    ssn: "",
    edipi: "",
    street: "",
    city: "",
    state: "",
    zip: "",
  } as IdentifierInput,
};

function captureForm(): void {
  if (!document.getElementById("last")) return;
  state.identifiers = readIdentifiers();
  const understand = document.getElementById("understand") as HTMLInputElement | null;
  if (understand) {
    state.understandText = understand.value;
    state.understood = understand.value.trim() === "I UNDERSTAND";
  }
}

function $(html: string): HTMLElement {
  const root = document.getElementById("app");
  if (!root) throw new Error("missing app root");
  root.innerHTML = html;
  return root;
}

function field(id: string): string {
  const el = document.getElementById(id) as HTMLInputElement | null;
  return el ? el.value.trim() : "";
}

function readIdentifiers(): IdentifierInput {
  return {
    last: field("last"),
    first: field("first"),
    middle: field("middle"),
    dob: field("dob"),
    ssn: field("ssn"),
    edipi: field("edipi"),
    street: field("street"),
    city: field("city"),
    state: field("state"),
    zip: field("zip"),
  };
}

function allPages(): PageRef[] {
  const pages: PageRef[] = [];
  for (const file of state.outputs) {
    for (let i = 0; i < file.pageCount; i++) pages.push({ fileId: file.id, pageIndex: i });
  }
  return pages;
}

function flatPages(): Array<{ file: OutputFile; pageIndex: number }> {
  const pages: Array<{ file: OutputFile; pageIndex: number }> = [];
  for (const file of state.outputs) {
    for (let i = 0; i < file.pageCount; i++) pages.push({ file, pageIndex: i });
  }
  return pages;
}

async function renderOutputPages(bytes: Uint8Array): Promise<string[]> {
  const doc = await loadPdf(pdfjs as never, bytes);
  const images: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 1.2 });
    const canvas = createBrowserCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = canvas.getContext("2d");
    await page.render({ canvasContext: ctx, viewport, canvas: canvas.canvas }).promise;
    const jpeg = await canvas.toJpeg(0.8);
    let binary = "";
    for (const b of jpeg) binary += String.fromCharCode(b);
    images.push(`data:image/jpeg;base64,${btoa(binary)}`);
  }
  if (doc.destroy) await doc.destroy();
  return images;
}

async function countPages(file: File): Promise<number> {
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await loadPdf(pdfjs as never, data);
  const n = doc.numPages;
  if (doc.destroy) await doc.destroy();
  return n;
}

async function runRedaction(): Promise<void> {
  state.busy = true;
  state.message = "Reading files.";
  render();
  let ocr: OcrEngine | null = null;
  try {
    captureForm();
    const input = state.identifiers;
    const common = [input.last, input.first, input.middle].find((part) => COMMON_WORD_NAMES.has(norm(part)));
    if (common && !state.commonWordChosen) {
      state.pendingCommonWord = common;
      state.busy = false;
      state.message = `${common} is also an ordinary word. Choose how to match it before redacting.`;
      render();
      return;
    }
    const targets = buildTargets({ ...input, commonWordMode: state.commonWordMode });
    const outputs: OutputFile[] = [];
    let totalPages = 0;
    for (const file of state.files) totalPages += await countPages(file);
    if (totalPages > PAGE_WARN) {
      state.message = `This set has ${totalPages} pages. Processing continues one page at a time, and it may take a long time.`;
      render();
    }
    for (const file of state.files) {
      state.message = `Redacting ${file.name}.`;
      render();
      const data = new Uint8Array(await file.arrayBuffer());
      const probe = await loadPdf(pdfjs as never, data);
      let needsOcr = false;
      for (let i = 1; i <= probe.numPages; i++) {
        const page = await probe.getPage(i);
        const content = await page.getTextContent();
        const text = content.items.map((item) => ("str" in item ? item.str : "")).join("");
        if (text.length < 100) needsOcr = true;
      }
      if (probe.destroy) await probe.destroy();
      if (needsOcr && !ocr) {
        const embedded = (globalThis as { __OCR_ASSETS__?: Parameters<typeof createOcrEngine>[0] }).__OCR_ASSETS__;
        ocr = await createOcrEngine(embedded ?? "/tesseract");
      }
      const result = await redactPdfToImages(
        pdfjs as never,
        data,
        targets,
        createBrowserCanvas,
        ocr ?? undefined,
        (page, total) => {
          state.message = `Redacting ${file.name}, page ${page} of ${total}.`;
          const status = document.getElementById("status");
          if (status) status.textContent = state.message;
        },
      );
      const source = await loadPdf(pdfjs as never, data);
      const pageTexts: string[] = [];
      for (let i = 1; i <= source.numPages; i++) {
        const page = await source.getPage(i);
        const content = await page.getTextContent();
        pageTexts.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
      }
      if (source.destroy) await source.destroy();
      outputs.push({
        id: `${file.name}-${outputs.length}`,
        name: file.name.replace(/\.pdf$/i, "") + "_redacted.pdf",
        bytes: result.bytes,
        pageCount: result.pageCount,
        pageImages: await renderOutputPages(result.bytes),
        redactedText: redactPlainText(pageTexts.join("\n"), input),
      });
    }
    state.outputs = outputs;
    state.checked = new Set();
    state.current = 0;
    refreshEstimate();
    state.message = "Redaction finished. Open every page and mark it checked.";
  } catch (error) {
    state.message = error instanceof Error ? error.message : String(error);
  } finally {
    if (ocr) await ocr.terminate();
    state.busy = false;
    render();
  }
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

function download(file: OutputFile): void {
  const copy = new Uint8Array(file.bytes.byteLength);
  copy.set(file.bytes);
  const blob = new Blob([copy.buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
}

function render(): void {
  const scrollY = window.scrollY;
  captureForm();
  const pages = flatPages();
  const unlocked = analysisUnlocked(allPages(), state.checked);
  const current = pages[state.current];
  const root = $(`
    <a class="skip" href="#records">Skip to records</a>
    <p class="banner">Browser app. PDFs stay on this computer.</p>
    <p class="muted">Open the downloaded HTML file directly, or open the hosted page once and install it from the browser menu. After that, redaction and OCR work without a network. Analysis still needs a connection to api.anthropic.com.</p>
    <h1>VA Claim Prep Kit</h1>
    <p>This page redacts record PDFs in your browser. The files stay on this computer.</p>
    <p><strong>Veterans Crisis Line: 988, then press 1.</strong></p>
    <section>
      <h2>Read this first</h2>
      <p>Redaction can miss handwriting, poor scans, stamps, and barcodes. It does not guarantee that every identifier is gone. This tool is not a VSO and does not guarantee any rating or outcome.</p>
      <p class="warning">Open every output page before you share or upload a file.</p>
      <p>If you later run analysis, only redacted text is sent to Anthropic. The original PDFs are not uploaded by this page.</p>
      <label>Type I UNDERSTAND to continue <input id="understand" type="text" value="${escapeAttr(state.understandText)}" autocomplete="off"></label>
    </section>
    <section>
      <h2>Identifiers to redact</h2>
      <p class="muted">These values stay in memory for this session. They are not written to disk.</p>
      <label>Last name <input id="last" type="text" value="${escapeAttr(state.identifiers.last)}"></label>
      <label>First name <input id="first" type="text" value="${escapeAttr(state.identifiers.first)}"></label>
      <label>Middle name <input id="middle" type="text" value="${escapeAttr(state.identifiers.middle)}"></label>
      <label>Date of birth <input id="dob" type="text" placeholder="MM/DD/YYYY" value="${escapeAttr(state.identifiers.dob)}"></label>
      <label>SSN <input id="ssn" type="password" value="${escapeAttr(state.identifiers.ssn)}"></label>
      <label>DOD ID <input id="edipi" type="text" value="${escapeAttr(state.identifiers.edipi)}"></label>
      <label>Street <input id="street" type="text" value="${escapeAttr(state.identifiers.street)}"></label>
      <label>City <input id="city" type="text" value="${escapeAttr(state.identifiers.city)}"></label>
      <label>State <input id="state" type="text" value="${escapeAttr(state.identifiers.state)}"></label>
      <label>ZIP <input id="zip" type="text" value="${escapeAttr(state.identifiers.zip)}"></label>
    </section>
    <section id="records">
      <h2>Records</h2>
      <div class="drop" id="drop">
        <p>Drop PDF files here, or choose files.</p>
        <input id="picker" type="file" accept="application/pdf" multiple>
      </div>
      <p>${state.files.length === 1 ? "1 file selected." : `${state.files.length} files selected.`}</p>
      ${state.files.length ? `<ul class="file-list">${state.files.map((file) => `<li>${escapeAttr(file.name)}</li>`).join("")}</ul>` : ""}
      ${state.pendingCommonWord ? `<p class="warning">${escapeAttr(state.pendingCommonWord)} is also an ordinary word. Choose how to match it.</p>
        <button id="cw-all">Redact every occurrence</button>
        <button id="cw-cap">Redact only capitalized occurrences</button>
        <button id="cw-skip">Skip this name part</button>` : ""}
      <button id="redact" ${!state.understood || state.files.length === 0 || state.busy ? "disabled" : ""}>Redact</button>
      <p id="status">${escapeAttr(state.message)}</p>
    </section>
    <section>
      <h2>Check every page</h2>
      ${current ? `
        <p>${current.file.name}, page ${current.pageIndex + 1} of ${current.file.pageCount}</p>
        <div class="page-view"><img alt="Redacted page" src="${current.file.pageImages[current.pageIndex]}" style="width:${Math.round(state.zoom * 100)}%"></div>
        <button id="zoom-out">Zoom out</button>
        <button id="zoom-in">Zoom in</button>
        <label><input type="checkbox" id="checked" ${state.checked.has(pageKey(current.file.id, current.pageIndex)) ? "checked" : ""}> I checked this page</label>
        <button id="prev" ${state.current === 0 ? "disabled" : ""}>Previous page</button>
        <button id="next" ${state.current >= pages.length - 1 ? "disabled" : ""}>Next page</button>
        <button id="download">Download this redacted PDF</button>
      ` : "<p>No redacted pages yet.</p>"}
    </section>
    <section>
      <h2>Rating schedule</h2>
      <p id="rules-date">${state.rules ? `Snapshot issue date: ${state.rules.issueDate}. ${state.rules.sectionCount} sections.` : "Loading the bundled rating schedule."}</p>
      <p class="muted">This is a dated snapshot. The current text at ecfr.gov governs a filing. There is no refresh button in this build.</p>
      <label>Section or diagnostic code <input id="rules-query" type="text" value="${escapeAttr(state.rulesQuery)}"></label>
      <button id="rules-search">Look up</button>
      <pre id="rules-result">${escapeAttr(state.rulesResult)}</pre>
    </section>
    <section>
      <h2>Analysis</h2>
      <p>${unlocked ? "Every page is marked checked." : "Analysis stays locked until every output page is marked checked."}</p>
      <p>This build can send redacted text to Anthropic. Original PDFs are not sent. No request is made until you confirm the cost estimate. A live Anthropic call has not been tested in this preview.</p>
      <label>Anthropic API key <input id="api-key" type="password" value="${escapeAttr(state.apiKey)}"></label>
      <label><input type="checkbox" id="persist-key" ${state.persistKey ? "checked" : ""}> Store the key on this computer</label>
      <p class="muted">The key stays in memory unless you check that box. Anyone who can use this browser profile can read a stored key.</p>
      <label>MY CONTEXT, no identifiers <textarea id="context">${escapeAttr(state.context)}</textarea></label>
      <p id="estimate">${escapeAttr(state.estimateText || "Cost estimate appears after redaction.")}</p>
      <button id="analyze" ${unlocked ? "" : "disabled"}>Start analysis</button>
      <button id="next-batch" ${unlocked && state.analysis ? "" : "disabled"}>Process next batch</button>
      <button id="download-analysis" ${state.analysis?.claimAnalysis ? "" : "disabled"}>Download claim analysis</button>
      <pre id="analysis-result">${escapeAttr(state.inventory || state.analysis?.claimAnalysis || "")}</pre>
    </section>
    <section>
      <h2>Exam prep</h2>
      <p>Exam prep needs a completed claim analysis. Describe your worst days, not your best days.</p>
      <button id="exam-start" ${state.analysis?.claimAnalysis ? "" : "disabled"}>Start exam prep</button>
      <label>Your answer <textarea id="exam-answer">${escapeAttr(state.examAnswer)}</textarea></label>
      <button id="exam-continue" ${state.examPrep ? "" : "disabled"}>Send answer</button>
      <pre id="exam-result">${escapeAttr(state.examPrep)}</pre>
    </section>
    <section>
      <h2>Claude Code export</h2>
      <p>The zip contains redacted PDFs and notes only. Original files are not included.</p>
      <button id="export-zip" ${state.outputs.length ? "" : "disabled"}>Download Claude Code zip</button>
    </section>
  `);

  const understand = root.querySelector("#understand") as HTMLInputElement;
  understand.addEventListener("input", () => {
    state.understandText = understand.value;
    state.understood = understand.value.trim() === "I UNDERSTAND";
    const redact = root.querySelector("#redact") as HTMLButtonElement | null;
    if (redact) redact.disabled = !state.understood || state.files.length === 0 || state.busy;
  });

  const picker = root.querySelector("#picker") as HTMLInputElement;
  picker.addEventListener("change", () => {
    state.files = Array.from(picker.files ?? []);
    render();
  });
  const drop = root.querySelector("#drop") as HTMLElement;
  drop.addEventListener("dragover", (event) => event.preventDefault());
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    state.files = Array.from(event.dataTransfer?.files ?? []).filter((file) => file.name.toLowerCase().endsWith(".pdf"));
    render();
  });

  root.querySelector("#redact")?.addEventListener("click", () => {
    void runRedaction();
  });
  root.querySelector("#cw-all")?.addEventListener("click", () => {
    state.commonWordMode = "all";
    state.commonWordChosen = true;
    state.pendingCommonWord = "";
    render();
  });
  root.querySelector("#cw-cap")?.addEventListener("click", () => {
    state.commonWordMode = "capitalized";
    state.commonWordChosen = true;
    state.pendingCommonWord = "";
    render();
  });
  root.querySelector("#cw-skip")?.addEventListener("click", () => {
    state.commonWordMode = "skip";
    state.commonWordChosen = true;
    state.pendingCommonWord = "";
    render();
  });
  root.querySelector("#zoom-in")?.addEventListener("click", () => {
    state.zoom = Math.min(2.5, state.zoom + 0.25);
    render();
  });
  root.querySelector("#zoom-out")?.addEventListener("click", () => {
    state.zoom = Math.max(0.5, state.zoom - 0.25);
    render();
  });

  root.querySelector("#export-zip")?.addEventListener("click", () => {
    captureAnalysisForm();
    const zip = buildClaudeCodeZip({
      redactedFiles: state.outputs.map((file) => ({ name: file.name, bytes: file.bytes })),
      originalNames: state.files.map((file) => file.name),
      claimAnalysis: state.analysis?.claimAnalysis ?? "",
      examPrep: state.examPrep,
      context: state.context,
      rulesDate: state.rules?.issueDate ?? "",
    });
    const copy = new Uint8Array(zip.byteLength);
    copy.set(zip);
    const blob = new Blob([copy.buffer], { type: "application/zip" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "va-claim-prep-export.zip";
    a.click();
    URL.revokeObjectURL(url);
  });
  root.querySelector("#exam-start")?.addEventListener("click", () => {
    void beginExamPrep();
  });
  root.querySelector("#exam-continue")?.addEventListener("click", () => {
    void sendExamAnswer();
  });
  root.querySelector("#analyze")?.addEventListener("click", () => {
    void startAnalysis();
  });
  root.querySelector("#next-batch")?.addEventListener("click", () => {
    void processNextBatch();
  });
  root.querySelector("#download-analysis")?.addEventListener("click", () => {
    if (!state.analysis?.claimAnalysis) return;
    const blob = new Blob([state.analysis.claimAnalysis], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "claim_analysis.md";
    a.click();
    URL.revokeObjectURL(url);
  });

  root.querySelector("#rules-search")?.addEventListener("click", () => {
    const input = root.querySelector("#rules-query") as HTMLInputElement | null;
    state.rulesQuery = input ? input.value.trim() : "";
    void runRulesLookup();
  });

  if (current) {
    const box = root.querySelector("#checked") as HTMLInputElement;
    box.addEventListener("change", () => {
      const key = pageKey(current.file.id, current.pageIndex);
      if (box.checked) state.checked.add(key);
      else state.checked.delete(key);
      render();
    });
    root.querySelector("#prev")?.addEventListener("click", () => {
      state.current = Math.max(0, state.current - 1);
      render();
    });
    root.querySelector("#next")?.addEventListener("click", () => {
      state.current = Math.min(pages.length - 1, state.current + 1);
      render();
    });
    root.querySelector("#download")?.addEventListener("click", () => download(current.file));
  }
  window.scrollTo(0, scrollY);
}

async function runRulesLookup(): Promise<void> {
  if (!state.rules) {
    state.rulesResult = "The rating schedule snapshot is not loaded.";
    render();
    return;
  }
  try {
    const hits = await searchSnapshot(state.rules, state.rulesQuery);
    state.rulesResult = hits.length
      ? hits.map((hit) => `${hit.id}: ${hit.title}\n${hit.excerpt}`).join("\n\n")
      : "No matching section in this snapshot.";
  } catch (error) {
    state.rulesResult = error instanceof Error ? error.message : String(error);
  }
  render();
}

function captureAnalysisForm(): void {
  const key = document.getElementById("api-key") as HTMLInputElement | null;
  const persist = document.getElementById("persist-key") as HTMLInputElement | null;
  const context = document.getElementById("context") as HTMLTextAreaElement | null;
  if (key) state.apiKey = key.value;
  if (persist) state.persistKey = persist.checked;
  if (context) state.context = context.value;
}

function refreshEstimate(): void {
  const text = state.outputs.map((file) => file.redactedText).join("\n");
  if (!text) {
    state.estimateText = "Cost estimate appears after redaction.";
    return;
  }
  const estimate = estimateAnalysisCost(text, Math.max(state.outputs.length, 1));
  state.estimateText = `Model ${DEFAULT_MODEL}. Estimated input tokens: ${estimate.inputTokens}. Estimated output tokens: ${estimate.outputTokens}. Estimated cost: $${estimate.dollars.toFixed(2)}. The real bill is whatever Anthropic charges.`;
}

async function startAnalysis(): Promise<void> {
  captureAnalysisForm();
  if (!analysisUnlocked(allPages(), state.checked)) {
    state.message = "Analysis stays locked until every output page is marked checked.";
    render();
    return;
  }
  setApiKey(state.apiKey, state.persistKey);
  if (!getApiKey()) {
    state.message = "Enter an Anthropic API key before analysis.";
    render();
    return;
  }
  refreshEstimate();
  state.busy = true;
  render();
  try {
    const client = createBrowserClient();
    state.inventory = await runInventory(
      client,
      getApiKey(),
      state.outputs.map((file) => ({ name: file.name, pages: file.pageCount })),
    );
    state.analysis = {
      claimAnalysis: "",
      nextBatch: 0,
      context: state.context,
      batches: state.outputs.map((file) => ({ fileName: file.name, text: file.redactedText })),
    };
  } catch (error) {
    state.message = error instanceof Error ? error.message : String(error);
  } finally {
    state.busy = false;
    render();
  }
}

async function processNextBatch(): Promise<void> {
  captureAnalysisForm();
  if (!state.analysis) return;
  if (!analysisUnlocked(allPages(), state.checked)) return;
  setApiKey(state.apiKey, state.persistKey);
  state.busy = true;
  render();
  try {
    state.analysis = await runNextBatch(createBrowserClient(), getApiKey(), state.analysis);
  } catch (error) {
    state.message = error instanceof Error ? error.message : String(error);
  } finally {
    state.busy = false;
    render();
  }
}

async function beginExamPrep(): Promise<void> {
  captureAnalysisForm();
  setApiKey(state.apiKey, state.persistKey);
  if (!state.analysis?.claimAnalysis) {
    state.message = "Exam prep needs a completed claim analysis.";
    render();
    return;
  }
  if (!getApiKey()) {
    state.message = "Enter an Anthropic API key before exam prep.";
    render();
    return;
  }
  try {
    state.examPrep = await startExamPrep(createBrowserClient(), getApiKey(), state.analysis.claimAnalysis);
  } catch (error) {
    state.message = error instanceof Error ? error.message : String(error);
  }
  render();
}

async function sendExamAnswer(): Promise<void> {
  captureAnalysisForm();
  const answer = document.getElementById("exam-answer") as HTMLTextAreaElement | null;
  state.examAnswer = answer ? answer.value : state.examAnswer;
  if (!state.analysis?.claimAnalysis || !state.examPrep) return;
  try {
    state.examPrep = await continueExamPrep(
      createBrowserClient(),
      getApiKey(),
      state.analysis.claimAnalysis,
      state.examPrep,
      state.examAnswer,
    );
    state.examAnswer = "";
  } catch (error) {
    state.message = error instanceof Error ? error.message : String(error);
  }
  render();
}

async function start(): Promise<void> {
  if ("serviceWorker" in navigator) {
    try {
      await navigator.serviceWorker.register("/sw.js");
    } catch {
      // The page still works online if the service worker cannot register.
    }
  }
  render();
  try {
    state.rules = await loadSnapshot();
  } catch (error) {
    state.rulesResult = error instanceof Error ? error.message : String(error);
  }
  try {
    const saved = await loadAnalysisState();
    if (saved) state.analysis = saved;
  } catch {
    // Resume is optional if IndexedDB is unavailable.
  }
  render();
}

void start();
