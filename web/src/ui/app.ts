import * as pdfjs from "pdfjs-dist";
import { buildTargets, type IdentifierInput } from "../engine";
import { COMMON_WORD_NAMES } from "../engine/constants";
import { norm } from "../engine/normalize";
import { createOcrEngine, OCR_DPI, type OcrEngine } from "../ocr/recognize";
import { createBrowserCanvas } from "../pdf/browserCanvas";
import { loadPdf, rebuildRedactedPdf, redactPdfToImages, type ManualBox, type PagePlan } from "../pdf/redactPdf";
import { analysisUnlocked, pageKey, type PageRef } from "../verify/state";
import { loadSnapshot, searchSnapshot, type RuleSnapshot } from "../rules/snapshot";
import { createBrowserClient, validateProviderKey } from "../ai/client";
import { estimateAnalysisCost } from "../ai/cost";
import { keyMatchesProvider } from "../ai/keyPrefix";
import { getApiKey, setApiKey } from "../ai/keyStore";
import { defaultModel, MODELS } from "../ai/models";
import { finishOpenRouterSignIn, oauthAvailable, startOpenRouterSignIn } from "../ai/oauth";
import { BETA_NOTE, PROVIDERS, type ProviderId } from "../ai/providers";
import { redactPlainText } from "../ai/redactedText";
import { loadAnalysisState, type AnalysisState } from "../ai/resume";
import { runInventory, runNextBatch } from "../ai/runAnalysis";
import {
  RATING_SOURCE_NOTE,
  RECENT_RECORD_NOTE,
  ratedContext,
  buildIncreaseReview,
  formatIncreaseReview,
  renderIncreaseReview,
  type IncreaseReview,
  type RatedCondition,
} from "../ai/increaseReview";
import { continueExamPrep, startExamPrep } from "../ai/examPrep";
import { buildClaudeCodeZip, buildRedactedZip } from "../export/zipExport";
import { buildChatBatches, zipChatBatch } from "../export/chatExport";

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
  source: Uint8Array;
  pages: PagePlan[];
  manual: ManualBox[][];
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
  ratedAnswer: "" as "" | "yes" | "no",
  ratedConditions: [] as RatedCondition[],
  increaseReview: null as IncreaseReview | null,
  analysis: null as AnalysisState | null,
  inventory: "",
  estimateText: "",
  examPrep: "",
  examAnswer: "",
  extraTerms: [] as string[],
  draftBox: null as ManualBox | null,
  view: "landing" as "landing" | "disclaimer" | "kit" | "help",
  kitStep: "identifiers" as "identifiers" | "redact" | "review" | "download" | "analysis",
  provider: "anthropic" as ProviderId,
  model: "claude-sonnet-5-6",
  customModel: "",
  keyChecked: false,
  keyMessage: "",
  textSize: 18,
  chatBatches: [] as Array<{ index: number; prompt: string; zip: Uint8Array }>,
  estimate: null as { inputTokens: number; outputTokens: number; dollars: number } | null,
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
    const targets = targetsFor(input);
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
      if (!ocr) {
        const embedded = (globalThis as { __OCR_ASSETS__?: Parameters<typeof createOcrEngine>[0] }).__OCR_ASSETS__;
        ocr = await createOcrEngine(embedded ?? "/tesseract");
      }
      const output: OutputFile = {
        id: `${file.name}-${outputs.length}`,
        name: file.name.replace(/\.pdf$/i, "") + "_redacted.pdf",
        bytes: result.bytes,
        pageCount: result.pageCount,
        pageImages: await renderOutputPages(result.bytes),
        redactedText: "",
        source: data,
        pages: result.pages,
        manual: Array.from({ length: result.pageCount }, () => []),
      };
      state.message = `Reading the redacted pages of ${file.name}.`;
      render();
      await refreshAnalysisText(output, ocr);
      outputs.push(output);
    }
    state.outputs = outputs;
    state.checked = new Set();
    state.current = 0;
    refreshEstimate();
    state.kitStep = "review";
    location.hash = "#/kit/review";
    state.message = "Redaction finished. Open every page and mark it checked.";
  } catch (error) {
    state.message = error instanceof Error ? error.message : String(error);
  } finally {
    if (ocr) await ocr.terminate();
    state.busy = false;
    render();
  }
}

function targetsFor(input: IdentifierInput) {
  const targets = buildTargets({ ...input, commonWordMode: state.commonWordMode });
  for (const term of state.extraTerms) targets.add(term, "extra-name");
  return targets;
}

async function burnOutput(file: OutputFile): Promise<void> {
  file.bytes = await rebuildRedactedPdf(
    pdfjs as never,
    file.source,
    file.pages,
    file.manual,
    createBrowserCanvas,
  );
    file.pageImages = await renderOutputPages(file.bytes);
}

async function textFromRedactedPdf(bytes: Uint8Array, ocr: OcrEngine): Promise<string> {
  const doc = await loadPdf(pdfjs as never, bytes);
  const parts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: OCR_DPI / 72 });
    const canvas = createBrowserCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas: canvas.canvas }).promise;
    parts.push(await ocr.readText(canvas.canvas as HTMLCanvasElement, "3"));
  }
  if (doc.destroy) await doc.destroy();
  return parts.join("\n");
}

async function refreshAnalysisText(file: OutputFile, ocr: OcrEngine): Promise<void> {
  const text = await textFromRedactedPdf(file.bytes, ocr);
  file.redactedText = redactPlainText(text, state.identifiers, state.extraTerms);
}

async function addManualBox(box: ManualBox): Promise<void> {
  const current = flatPages()[state.current];
  if (!current) return;
  current.file.manual[current.pageIndex].push(box);
  state.draftBox = null;
  state.checked.delete(pageKey(current.file.id, current.pageIndex));
  state.busy = true;
  state.message = "Adding the black box.";
  render();
  try {
    await burnOutput(current.file);
    const embedded = (globalThis as { __OCR_ASSETS__?: Parameters<typeof createOcrEngine>[0] }).__OCR_ASSETS__;
    const ocr = await createOcrEngine(embedded ?? "/tesseract");
    try {
      await refreshAnalysisText(current.file, ocr);
    } finally {
      await ocr.terminate();
    }
    state.message = "Black box added. Check this page again.";
  } catch (error) {
    state.message = error instanceof Error ? error.message : String(error);
  } finally {
    state.busy = false;
    render();
  }
}

async function removeManualBox(index: number): Promise<void> {
  const current = flatPages()[state.current];
  if (!current) return;
  current.file.manual[current.pageIndex].splice(index, 1);
  state.checked.delete(pageKey(current.file.id, current.pageIndex));
  state.busy = true;
  render();
  try {
    await burnOutput(current.file);
    const embedded = (globalThis as { __OCR_ASSETS__?: Parameters<typeof createOcrEngine>[0] }).__OCR_ASSETS__;
    const ocr = await createOcrEngine(embedded ?? "/tesseract");
    try {
      await refreshAnalysisText(current.file, ocr);
    } finally {
      await ocr.terminate();
    }
    state.message = "Black box removed. Check this page again.";
  } catch (error) {
    state.message = error instanceof Error ? error.message : String(error);
  } finally {
    state.busy = false;
    render();
  }
}

async function redactEverywhere(): Promise<void> {
  const input = document.getElementById("extra-term") as HTMLInputElement | null;
  const term = input?.value.trim() ?? "";
  if (term.length < 3) {
    state.message = "Type at least 3 characters to redact everywhere.";
    render();
    return;
  }
  if (!state.extraTerms.includes(term)) state.extraTerms.push(term);
  state.busy = true;
  state.message = "Redacting that term in every file.";
  render();
  let ocr: OcrEngine | null = null;
  try {
    const targets = targetsFor(state.identifiers);
    for (let i = 0; i < state.outputs.length; i++) {
      const file = state.files[i];
      const output = state.outputs[i];
      const data = new Uint8Array(await file.arrayBuffer());
      let needsOcr = false;
      const probe = await loadPdf(pdfjs as never, data);
      for (let p = 1; p <= probe.numPages; p++) {
        const page = await probe.getPage(p);
        const content = await page.getTextContent();
        const text = content.items.map((item) => ("str" in item ? item.str : "")).join("");
        if (text.length < 100) needsOcr = true;
      }
      if (probe.destroy) await probe.destroy();
      if (needsOcr && !ocr) {
        const embedded = (globalThis as { __OCR_ASSETS__?: Parameters<typeof createOcrEngine>[0] }).__OCR_ASSETS__;
        ocr = await createOcrEngine(embedded ?? "/tesseract");
      }
      const result = await redactPdfToImages(pdfjs as never, data, targets, createBrowserCanvas, ocr ?? undefined);
      output.source = data;
      output.pages = result.pages;
      output.manual = output.manual.length === result.pageCount
        ? output.manual
        : Array.from({ length: result.pageCount }, () => []);
      await burnOutput(output);
      if (!ocr) {
        const embedded = (globalThis as { __OCR_ASSETS__?: Parameters<typeof createOcrEngine>[0] }).__OCR_ASSETS__;
        ocr = await createOcrEngine(embedded ?? "/tesseract");
      }
      await refreshAnalysisText(output, ocr);
      for (let p = 0; p < output.pageCount; p++) state.checked.delete(pageKey(output.id, p));
    }
    state.message = "That term was redacted everywhere. Check the changed pages again.";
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

function disclaimerAccepted(): boolean {
  try {
    return sessionStorage.getItem("claim-prep-understood") === "1";
  } catch {
    return state.understood;
  }
}

function applyRoute(): void {
  const hash = location.hash.replace(/^#/, "") || "/";
  if (hash.startsWith("/kit")) {
    if (!disclaimerAccepted()) {
      state.view = "disclaimer";
      if (location.hash !== "#/disclaimer") location.hash = "#/disclaimer";
      return;
    }
    state.view = "kit";
    const step = hash.split("/")[2];
    if (step === "identifiers" || step === "redact" || step === "review" || step === "download" || step === "analysis") {
      state.kitStep = step;
    }
    return;
  }
  if (hash === "/help") {
    state.view = "help";
    return;
  }
  state.view = hash === "/disclaimer" ? "disclaimer" : "landing";
}

function stepClass(id: typeof state.kitStep, unlocked: boolean): string {
  if ((id === "analysis" || id === "download") && !unlocked) return "locked";
  if (id === "review" && state.outputs.length === 0) return "locked";
  if (state.kitStep === id) return "current";
  if (id === "identifiers" && state.kitStep !== "identifiers") return "done";
  if (id === "redact" && state.outputs.length > 0) return "done";
  if (id === "review" && unlocked) return "done";
  return "";
}

function stepMark(kind: string, index: number): string {
  if (kind === "done") {
    return `<span class="step-mark" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" stroke-width="2"/></svg></span><span class="sr-only">Done. </span>`;
  }
  if (kind === "locked") {
    return `<span class="step-mark" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16"><rect x="3.5" y="7" width="9" height="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></span><span class="sr-only">Locked. </span>`;
  }
  return `<span class="step-mark">${index + 1}</span>`;
}

function footerBar(): string {
  return `
    <footer class="site-footer">
      <p>Not affiliated with VA. Not legal advice. Not medical advice.</p>
    </footer>
  `;
}

function headerBar(): string {
  return `
    <header class="site-header">
      <p class="wordmark">VA Claim Prep Kit</p>
      <div class="text-size" role="group" aria-label="Text size">
        <button type="button" id="text-smaller">Smaller text</button>
        <button type="button" id="text-larger">Larger text</button>
      </div>
      <p class="header-note">Not affiliated with VA</p>
    </header>
    <p class="crisis-bar"><strong>Veterans Crisis Line: 988, then press 1.</strong></p>
  `;
}

let shownStep = "";

function defaultStatus(unlocked: boolean): string {
  if (state.kitStep === "identifiers") return "Enter the identifiers to remove. They stay on this computer.";
  if (state.kitStep === "redact") {
    return state.outputs.length
      ? "Redaction finished. Open every page and mark it checked."
      : "Choose the record PDFs and select Redact.";
  }
  if (state.kitStep === "review") return "Redaction finished. Open every page and mark it checked.";
  if (state.kitStep === "download") {
    return unlocked
      ? "All pages checked. Download your redacted files."
      : "Download opens after every page is checked.";
  }
  return unlocked
    ? "Every page is marked checked."
    : "Analysis stays locked until every output page is marked checked.";
}

function render(): void {
  const scrollY = window.scrollY;
  captureForm();
  applyRoute();
  const pages = flatPages();
  const unlocked = analysisUnlocked(allPages(), state.checked);
  if (state.view === "kit" && shownStep !== state.kitStep && !state.busy) {
    state.message = defaultStatus(unlocked);
    shownStep = state.kitStep;
  } else if (state.view === "kit" && !state.message) {
    state.message = defaultStatus(unlocked);
  }
  const current = pages[state.current];
  const root = $(`
    ${headerBar()}
    ${state.view === "landing" ? landingView() : ""}
    ${state.view === "disclaimer" ? disclaimerView() : ""}
    ${state.view === "kit" ? kitView(pages, current, unlocked) : ""}
    ${state.view === "help" ? helpView() : ""}
    ${footerBar()}
  `);
  bindView(root, pages, current);
  window.scrollTo(0, scrollY);
}

function landingView(): string {
  return `
    <section class="landing">
      <div class="hero">
        <div class="hero-copy">
          <h1>Redact claim records on this computer</h1>
          <p>This kit removes personal identifiers from VA claim PDFs, lets you check every page, and can prepare a claim analysis and C&amp;P exam notes with your own AI provider key (Anthropic, OpenAI, or OpenRouter).</p>
          <p>I built this after going through the claim process myself. I'm sharing it so the next person has an easier start.</p>
        </div>
        <div class="hero-side">
          <p class="hero-actions">
            <a class="button primary" id="start" href="#/disclaimer">Start</a>
          </p>
          <p class="secondary-links">
            <a href="https://github.com/csimser/va-claim-prep-kit/releases/latest">Download the offline file</a>
            <a href="https://github.com/csimser/va-claim-prep-kit">Source on GitHub</a>
            <a href="#/help">Guide for a helper</a>
          </p>
        </div>
      </div>
      <h2>How it works</h2>
      <ol class="how">
        <li>
          <span class="how-num">1</span>
          <strong>Redact</strong>
          <span>Remove identifiers from the record PDFs on this computer.</span>
        </li>
        <li>
          <span class="how-num">2</span>
          <strong>Review every page</strong>
          <span>Open each output page and mark it checked.</span>
        </li>
        <li>
          <span class="how-num">3</span>
          <strong>Analyze, optional</strong>
          <span>Use your own AI provider key (Anthropic, OpenAI, or OpenRouter) if you want a claim analysis.</span>
        </li>
      </ol>
      <div class="privacy">
        <h2>Privacy</h2>
        <p>The files stay on this computer. They are not uploaded by this page. If you choose analysis, only redacted text is sent to the AI provider you choose.</p>
      </div>
    </section>
  `;
}

function activeModel(): string {
  if (state.provider === "openrouter" && state.customModel.trim()) return state.customModel.trim();
  return state.model || defaultModel(state.provider).id;
}

function choiceHtml(): string {
  const hosted = oauthAvailable();
  return `
    <div class="choice" id="analysis-choice">
      <article class="choice-card">
        <h2>Sign in with OpenRouter ${PROVIDERS.openrouter.beta ? "<span class=\"beta\">Beta</span>" : ""}</h2>
        <p>OpenRouter can make a key after you sign in. You do not copy the key yourself.</p>
        ${PROVIDERS.openrouter.beta ? `<p class="muted">${BETA_NOTE}</p>` : ""}
        ${hosted
          ? `<button id="openrouter-signin">Sign in with OpenRouter</button>`
          : `<p>This offline file cannot finish OpenRouter sign-in. Paste an OpenRouter key below.</p>`}
      </article>
      <article class="choice-card">
        <h2>Paste an Anthropic key <span class="recommended">Recommended</span></h2>
        <p>Anthropic is the tested option. Choose this if you already have an Anthropic key, or follow the guide below.</p>
        <button id="pick-anthropic">Use Anthropic</button>
      </article>
      <article class="choice-card">
        <h2>Paste an OpenAI key ${PROVIDERS.openai.beta ? "<span class=\"beta\">Beta</span>" : ""}</h2>
        <p>OpenAI calls from the browser worked in a header check. A live account has not been tested.</p>
        ${PROVIDERS.openai.beta ? `<p class="muted">${BETA_NOTE}</p>` : ""}
        <button id="pick-openai">Use OpenAI</button>
      </article>
    </div>
  `;
}

function guideHtml(): string {
  const guides: Record<ProviderId, Array<[string, string]>> = {
    anthropic: [
      ["Sign in or create an account.", "https://platform.claude.com/"],
      ["Buy at least $5 of credits.", "https://platform.claude.com/spending/billing"],
      ["Set a $10 monthly limit. Leave auto-reload off.", "https://platform.claude.com/spending/spend-limits"],
      ["Create a key and copy it once.", "https://platform.claude.com/keys/api-keys"],
    ],
    openai: [
      ["Sign in or create an account.", "https://platform.openai.com/signup"],
      ["Buy at least $5 of credits. The default amount is $10.", "https://platform.openai.com/settings/organization/billing"],
      ["Turn off auto-reload. OpenAI turns it on during setup. Set a $10 monthly limit.", "https://platform.openai.com/settings/organization/limits"],
      ["Create a key and copy it once.", "https://platform.openai.com/api-keys"],
    ],
    openrouter: [
      ["Sign in or create an account.", "https://openrouter.ai/"],
      ["Buy at least $5 of credits. A card purchase adds a fee. A $5 purchase costs $5.80.", "https://openrouter.ai/settings/credits"],
      ["Open privacy settings and keep zero data retention on.", "https://openrouter.ai/settings/privacy"],
      ["Create a key if you are pasting one. Set a $10 limit.", "https://openrouter.ai/settings/keys"],
    ],
  };
  const steps = guides[state.provider];
  return `
    <div class="guide" id="key-guide">
      <h2>How to get an ${escapeAttr(PROVIDERS[state.provider].label)} key</h2>
      <ol>
        ${steps.map(([text, href]) => `<li>${escapeAttr(text)} <a class="button" href="${href}" target="_blank" rel="noopener noreferrer">Open this page</a></li>`).join("")}
      </ol>
      <p>A typical claim analysis with the default model is often a few cents to a few dollars. The table below shows the estimate for your files.</p>
      <p><a href="${revokeUrl()}">Delete your key when you are done</a></p>
    </div>
  `;
}

function revokeUrl(): string {
  if (state.provider === "openai") return "https://platform.openai.com/api-keys";
  if (state.provider === "openrouter") return "https://openrouter.ai/settings/keys";
  return "https://platform.claude.com/keys/api-keys";
}

function keySafetyHtml(): string {
  return `
    <div class="safety">
      <h2>Keep the key private</h2>
      <p>Your key works like a credit card number. Never email it, text it, or read it aloud. VA and VSOs will never ask for it. Anyone who asks is running a scam.</p>
    </div>
  `;
}

function modelHtml(): string {
  const choices = MODELS.filter((model) => model.provider === state.provider);
  return `
    <label>Model
      <select id="model">
        ${choices.map((model) => `<option value="${escapeAttr(model.id)}" ${model.id === state.model ? "selected" : ""}>${escapeAttr(model.label)}${model.tested ? "" : " (not tested)"}</option>`).join("")}
      </select>
    </label>
    ${state.provider === "openrouter" ? `
      <details>
        <summary>Advanced</summary>
        <label>Any model id <input id="custom-model" type="text" value="${escapeAttr(state.customModel)}"></label>
        <p class="muted">Any model is not tested. If that model has no zero-data-retention endpoint, the request stops.</p>
      </details>
    ` : ""}
  `;
}

function claudeCodeZipHtml(enabled: boolean): string {
  return `
    <div class="claude-code-zip" id="claude-code-zip">
      <h2>For Claude Code users</h2>
      <p>Claude Code is Anthropic's tool that can read files on your computer.</p>
      <p>It runs the same analysis using your Claude subscription (Pro, Max, or Ultra) instead of API credits, and it handles large record sets in batches you can pause and resume.</p>
      <p>The zip contains your redacted PDFs (no originals), the filled-in prompts, and step-by-step instructions.</p>
      <p>If you do not know what Claude Code is, skip this. The other options do the same job.</p>
      <p>Use this zip only if you run Claude Code on this computer. Chat upload is the option for the ChatGPT or Claude chat you already use.</p>
      <button id="export-zip" ${enabled ? "" : "disabled"}>Download Claude Code zip</button>
    </div>
  `;
}

function helpView(): string {
  return `
    <section class="help-guide" id="helper-guide">
      <h1>For the family member helping you</h1>
      <p>This kit removes names, Social Security numbers, and other identifiers from VA claim PDFs on this computer. The files are not uploaded by the kit.</p>
      <ol>
        <li>Open the kit and read the warning. Type I UNDERSTAND.</li>
        <li>Enter the identifiers to hide. These stay in the browser for this session.</li>
        <li>Choose the PDF files and select Redact.</li>
        <li>Open every output page. Cover anything the kit missed. Check I checked this page on every page.</li>
        <li>Download the redacted PDFs only after every page is checked.</li>
        <li>Analysis is optional. An API key works like a credit card number. Do not email it or read it aloud. VA and VSOs will never ask for it.</li>
        <li>If you want free filing help, contact DAV, VFW, or the American Legion.</li>
      </ol>
      <p>Veterans Crisis Line: 988, then press 1.</p>
      <p><button id="print-guide">Print this guide</button></p>
    </section>
  `;
}

function disclaimerView(): string {
  return `
    <section>
      <h1>Read this first</h1>
      <p>Redaction can miss handwriting, poor scans, stamps, and barcodes. It does not guarantee that every identifier is gone. This tool is not a VSO and does not guarantee any rating or outcome.</p>
      <p class="warning">Open every output page before you share or upload a file.</p>
      <p>If you later run analysis, only redacted text is sent to the AI provider you choose. The original PDFs are not uploaded by this page.</p>
      <p>This kit is not legal advice and not medical advice. It is not affiliated with the Department of Veterans Affairs.</p>
      <label>Type I UNDERSTAND to continue <input id="understand" type="text" value="${escapeAttr(state.understandText)}" autocomplete="off"></label>
      <p><button class="primary" id="continue" ${state.understood ? "" : "disabled"}>Continue</button></p>
      <p><a href="#/">Back</a></p>
    </section>
  `;
}

function kitView(
  pages: Array<{ file: OutputFile; pageIndex: number }>,
  current: { file: OutputFile; pageIndex: number } | undefined,
  unlocked: boolean,
): string {
  const steps: Array<[typeof state.kitStep, string]> = [
    ["identifiers", "Identifiers"],
    ["redact", "Redact"],
    ["review", "Review pages"],
    ["download", "Download"],
    ["analysis", "Analysis"],
  ];
  return `
    <ol class="steps">
      ${steps.map(([id, label], index) => {
        const kind = stepClass(id, unlocked);
        return `<li class="${kind}"><a href="#/kit/${id}">${stepMark(kind, index)}<span>${label}</span></a></li>`;
      }).join("")}
    </ol>
    <p id="status" class="status">${escapeAttr(state.message || defaultStatus(unlocked))}</p>
    ${state.kitStep === "identifiers" ? `
      <section>
        <h1>Identifiers to redact</h1>
        <p class="muted">These values stay in memory for this session. They are not written to disk.</p>
        <div class="form-grid">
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
        </div>
        <p><a class="button primary" href="#/kit/redact">Continue</a></p>
      </section>
    ` : ""}
    ${state.kitStep === "redact" ? `
      <section id="records">
        <h1>Redact</h1>
        <div class="drop" id="drop">
          <p>Drop PDF files here, or choose files.</p>
          <input id="picker" type="file" accept="application/pdf" multiple>
        </div>
        <p>${state.files.length === 0 ? "No PDF files selected." : state.files.length === 1 ? "1 file selected." : `${state.files.length} files selected.`}</p>
        ${state.files.length ? `<ul class="file-list">${state.files.map((file) => `<li>${escapeAttr(file.name)}</li>`).join("")}</ul>` : ""}
        ${state.pendingCommonWord ? `<p class="warning">${escapeAttr(state.pendingCommonWord)} is also an ordinary word. Choose how to match it.</p>
          <button id="cw-all">Redact every occurrence</button>
          <button id="cw-cap">Redact only capitalized occurrences</button>
          <button id="cw-skip">Skip this name part</button>` : ""}
        <button class="primary" id="redact" ${!state.understood || state.files.length === 0 || state.busy ? "disabled" : ""}>Redact</button>
      </section>
    ` : ""}
    ${state.kitStep === "review" ? `
      <section>
        <h1>Review pages</h1>
        ${current ? `
          <div class="review-layout">
            <ol class="page-list">
              ${pages.map((page, index) => {
                const checked = state.checked.has(pageKey(page.file.id, page.pageIndex));
                const changed = page.file.manual[page.pageIndex].length > 0 && !checked;
                const label = checked ? "Checked" : changed ? "Changed" : "Unchecked";
                const chip = checked ? "checked" : changed ? "changed" : "unchecked";
                return `<li class="${index === state.current ? "current" : ""} ${chip}"><button class="page-pick" data-index="${index}"><span class="page-name"><span>${escapeAttr(page.file.name)}</span><span>Page ${page.pageIndex + 1}</span></span><span class="chip ${chip}">${label}</span></button></li>`;
              }).join("")}
            </ol>
            <div class="review-main">
              <p class="page-meta">${escapeAttr(current.file.name)}, page ${current.pageIndex + 1} of ${current.file.pageCount}</p>
              <div class="toolbar">
                <button id="add-box" ${state.draftBox ? "" : "disabled"}>Add black box</button>
                <button id="undo-box" ${current.file.manual[current.pageIndex].length ? "" : "disabled"}>Undo</button>
                <button id="zoom-out">Zoom out</button>
                <button id="zoom-in">Zoom in</button>
                <label class="missed">Missed term <input id="extra-term" type="text"></label>
                <button id="redact-everywhere">Redact this everywhere</button>
              </div>
              <div class="page-view">
                <div class="page-stage" id="page-stage" tabindex="0" style="width:${Math.round(state.zoom * 100)}%">
                  <img alt="Redacted page" draggable="false" src="${current.file.pageImages[current.pageIndex]}">
                  ${current.file.manual[current.pageIndex].map((box) => `<span class="manual-box" style="left:${box.x * 100}%;top:${box.y * 100}%;width:${box.w * 100}%;height:${box.h * 100}%"></span>`).join("")}
                  ${state.draftBox ? `<span class="manual-box draft" style="left:${state.draftBox.x * 100}%;top:${state.draftBox.y * 100}%;width:${state.draftBox.w * 100}%;height:${state.draftBox.h * 100}%"></span>` : ""}
                </div>
              </div>
              ${current.file.manual[current.pageIndex].length ? `<ul class="box-list">${current.file.manual[current.pageIndex].map((_, index) => `<li>Box ${index + 1} <button class="remove-box" data-index="${index}">Remove</button></li>`).join("")}</ul>` : ""}
              <p class="muted review-hint">Drag on the page to cover a miss, or focus the page and use the arrow keys. Shift plus arrows resizes the box. Enter adds it. Escape clears the draft.</p>
              <div class="confirm-bar">
                <label class="confirm"><input type="checkbox" id="checked" ${state.checked.has(pageKey(current.file.id, current.pageIndex)) ? "checked" : ""}> I checked this page</label>
                <div class="page-nav">
                  <button id="prev" ${state.current === 0 ? "disabled" : ""}>Previous page</button>
                  <button id="next" ${state.current >= pages.length - 1 ? "disabled" : ""}>Next page</button>
                </div>
              </div>
            </div>
          </div>
        ` : "<p>No redacted pages yet.</p>"}
      </section>
    ` : ""}
    ${state.kitStep === "download" ? `
      <section>
        <h1>Download</h1>
        ${!unlocked ? `
          <p>Download opens after every page is checked.</p>
        ` : `
          <button class="primary" id="download-all">Download all redacted PDFs</button>
          <ul class="file-downloads">
            ${state.outputs.map((file) => `
              <li>
                <span>${escapeAttr(file.name)}</span>
                <button class="download-one" data-id="${escapeAttr(file.id)}">Download</button>
              </li>
            `).join("")}
          </ul>
          ${claudeCodeZipHtml(true)}
        `}
      </section>
    ` : ""}
    ${state.kitStep === "analysis" ? `
      <section>
        <h1>Analysis</h1>
        <p>${unlocked ? "Every page is marked checked." : "Analysis stays locked until every output page is marked checked."}</p>
        <h2>Are you already rated for any conditions?</h2>
        <p>${RATING_SOURCE_NOTE}</p>
        <p>${RECENT_RECORD_NOTE}</p>
        <p>
          <button id="rated-yes" ${unlocked ? "" : "disabled"}>Yes, enter rated conditions</button>
          <button id="rated-no" ${unlocked ? "" : "disabled"}>No, skip this step</button>
        </p>
        ${state.ratedAnswer === "yes" ? `
          <div class="rated-form">
            <label>Condition name <input id="rated-name" type="text"></label>
            <label>Diagnostic code, if known <input id="rated-code" type="text"></label>
            <label>Current percentage <input id="rated-percent" type="number" min="0" max="100"></label>
            <label>Effective date <input id="rated-date" type="date"></label>
            <label>Or years rated <input id="rated-years" type="number" min="0"></label>
            <button id="rated-add">Add this condition</button>
          </div>
          ${state.ratedConditions.length ? `<ul>${state.ratedConditions.map((condition) => `<li>${escapeAttr(condition.name)}; code ${escapeAttr(condition.diagnosticCode || "not entered")}; ${condition.percent}%; ${escapeAttr(condition.effectiveDate || condition.yearsRated || "date not entered")}</li>`).join("")}</ul>` : "<p>No rated condition entered yet.</p>"}
          <button id="rated-review" ${state.ratedConditions.length ? "" : "disabled"}>Review rated conditions</button>
          ${state.increaseReview ? `
            ${renderIncreaseReview(state.increaseReview)}
            <p>
              <button id="print-review">Print review</button>
              <button id="download-review">Download review</button>
            </p>
          ` : ""}
        ` : ""}
        ${state.ratedAnswer === "no" ? "<p>Rated-condition review was skipped. The analysis steps below are unchanged.</p>" : ""}
        <p>An API key is a secret that lets this page send redacted text to a company and charge your account. Original PDFs are not sent.</p>
        ${choiceHtml()}
        ${guideHtml()}
        ${keySafetyHtml()}
        <label>API key <input id="api-key" type="password" value="${escapeAttr(state.apiKey)}" autocomplete="off"></label>
        <button id="check-key">Check this key</button>
        <p id="key-status">${escapeAttr(state.keyMessage)}</p>
        <label><input type="checkbox" id="persist-key" ${state.persistKey ? "checked" : ""}> Store the key on this computer</label>
        <p class="muted">The key stays in memory unless you check that box. The app forgets it when the tab closes if you leave that box empty. Anyone who can use this browser profile can read a stored key.</p>
        ${modelHtml()}
        <label>MY CONTEXT, no identifiers <textarea id="context">${escapeAttr(state.context)}</textarea></label>
        ${state.estimate ? `
          <table class="estimate-table">
            <tbody>
              <tr><th>Provider</th><td>${escapeAttr(PROVIDERS[state.provider].label)}</td></tr>
              <tr><th>Model</th><td>${escapeAttr(activeModel())}</td></tr>
              <tr><th>Input tokens</th><td>${state.estimate.inputTokens}</td></tr>
              <tr><th>Output tokens</th><td>${state.estimate.outputTokens}</td></tr>
              <tr><th>Estimated cost</th><td>$${state.estimate.dollars.toFixed(2)}</td></tr>
            </tbody>
          </table>
          <p>This is an estimate, not a quote. The real bill is whatever the provider charges.</p>
        ` : `<p id="estimate">Cost estimate appears after redaction.</p>`}
        <button class="primary" id="analyze" ${unlocked ? "" : "disabled"}>Start analysis</button>
        <button id="next-batch" ${unlocked && state.analysis ? "" : "disabled"}>Process next batch</button>
        <button id="download-analysis" ${state.analysis?.claimAnalysis ? "" : "disabled"}>Download claim analysis</button>
        <pre id="analysis-result">${escapeAttr(state.inventory || state.analysis?.claimAnalysis || "")}</pre>
      </section>
      <section>
        <h2>Use the ChatGPT or Claude you already pay for</h2>
        <p>Upload the redacted batches in the ChatGPT or Claude chat you already use. No API key is needed.</p>
        <p class="muted">Claude chat allows 20 files, and it reads pictures in a PDF only through page 100. ChatGPT paid plans allow 20 files in one message. Batches stay inside those limits. Checked January 2, 2027.</p>
        <button id="export-chat" ${unlocked ? "" : "disabled"}>Prepare chat batches</button>
        ${state.chatBatches.map((batch) => `
          <div class="chat-batch">
            <p><strong>Batch ${batch.index}</strong></p>
            <button class="download-chat" data-index="${batch.index}">Download batch ${batch.index}</button>
            <pre>${escapeAttr(batch.prompt)}</pre>
          </div>
        `).join("")}
      </section>
      <section>
        ${claudeCodeZipHtml(unlocked)}
      </section>
      <section>
        <h2>Need help filing?</h2>
        <p>Free help is available from accredited Veterans Service Organizations. They do not charge to help you file.</p>
        <p class="secondary-links">
          <a href="https://www.dav.org/">DAV</a>
          <a href="https://www.vfw.org/">VFW</a>
          <a href="https://www.legion.org/">American Legion</a>
        </p>
        <p><a href="#/help">Print the guide for a family member</a></p>
      </section>
      <section>
        <h2>Exam prep</h2>
        ${state.analysis?.claimAnalysis ? `
          <p>Describe your worst days, not your best days.</p>
          <button id="exam-start">Start exam prep</button>
          <label>Your answer <textarea id="exam-answer">${escapeAttr(state.examAnswer)}</textarea></label>
          <button id="exam-continue" ${state.examPrep ? "" : "disabled"}>Send answer</button>
          <pre id="exam-result">${escapeAttr(state.examPrep)}</pre>
        ` : `<p id="exam-locked">Exam prep opens after your claim analysis is done.</p>`}
      </section>
      <section>
        <h2>Rating schedule</h2>
        <p id="rules-date">${state.rules ? `Snapshot issue date: ${state.rules.issueDate}. ${state.rules.sectionCount} sections, including Part 4 and the Part 3 sections used for increase review.` : "Loading the bundled rating schedule."}</p>
        <p class="muted">This is a dated snapshot. The current text at ecfr.gov governs a filing. There is no refresh button in this build.</p>
        <label>Section or diagnostic code <input id="rules-query" type="text" value="${escapeAttr(state.rulesQuery)}"></label>
        <button id="rules-search">Look up</button>
        <pre id="rules-result">${escapeAttr(state.rulesResult)}</pre>
      </section>
    ` : ""}
  `;
}

function bindView(
  root: HTMLElement,
  pages: Array<{ file: OutputFile; pageIndex: number }>,
  current: { file: OutputFile; pageIndex: number } | undefined,
): void {
  const understand = root.querySelector("#understand") as HTMLInputElement | null;
  understand?.addEventListener("input", () => {
    state.understandText = understand.value;
    state.understood = understand.value.trim() === "I UNDERSTAND";
    const cont = root.querySelector("#continue") as HTMLButtonElement | null;
    if (cont) cont.disabled = !state.understood;
  });
  root.querySelector("#continue")?.addEventListener("click", () => {
    if (!state.understood) return;
    try {
      sessionStorage.setItem("claim-prep-understood", "1");
    } catch {
      // The in-memory flag still allows this session to continue.
    }
    location.hash = "#/kit/identifiers";
  });

  const picker = root.querySelector("#picker") as HTMLInputElement | null;
  picker?.addEventListener("change", () => {
    state.files = Array.from(picker.files ?? []);
    render();
  });
  const drop = root.querySelector("#drop") as HTMLElement | null;
  drop?.addEventListener("dragover", (event) => event.preventDefault());
  drop?.addEventListener("drop", (event) => {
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
  root.querySelectorAll(".page-pick").forEach((button) => {
    button.addEventListener("click", () => {
      state.current = Number((button as HTMLElement).dataset.index);
      render();
    });
  });

  root.querySelector("#download-all")?.addEventListener("click", () => {
    if (!analysisUnlocked(allPages(), state.checked)) return;
    const zip = buildRedactedZip(
      state.outputs.map((file) => ({ name: file.name, bytes: file.bytes })),
      state.files.map((file) => file.name),
    );
    const copy = new Uint8Array(zip.byteLength);
    copy.set(zip);
    const blob = new Blob([copy.buffer], { type: "application/zip" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "redacted-records.zip";
    a.click();
    URL.revokeObjectURL(url);
  });
  root.querySelectorAll(".download-one").forEach((button) => {
    button.addEventListener("click", () => {
      if (!analysisUnlocked(allPages(), state.checked)) return;
      const file = state.outputs.find((item) => item.id === (button as HTMLElement).dataset.id);
      if (file) download(file);
    });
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
  root.querySelector("#text-smaller")?.addEventListener("click", () => setTextSize(state.textSize - 2));
  root.querySelector("#text-larger")?.addEventListener("click", () => setTextSize(state.textSize + 2));
  root.querySelector("#print-guide")?.addEventListener("click", () => window.print());
  root.querySelector("#pick-anthropic")?.addEventListener("click", () => chooseProvider("anthropic"));
  root.querySelector("#pick-openai")?.addEventListener("click", () => chooseProvider("openai"));
  root.querySelector("#openrouter-signin")?.addEventListener("click", () => {
    void beginOpenRouter();
  });
  root.querySelector("#check-key")?.addEventListener("click", () => {
    void checkKey();
  });
  root.querySelector("#model")?.addEventListener("change", (event) => {
    state.model = (event.target as HTMLSelectElement).value;
    state.keyChecked = false;
    refreshEstimate();
    render();
  });
  root.querySelector("#export-chat")?.addEventListener("click", () => {
    void prepareChatBatches();
  });
  root.querySelectorAll(".download-chat").forEach((button) => {
    button.addEventListener("click", () => {
      const index = Number((button as HTMLElement).dataset.index);
      const batch = state.chatBatches.find((item) => item.index === index);
      if (!batch) return;
      const copy = new Uint8Array(batch.zip.byteLength);
      copy.set(batch.zip);
      const blob = new Blob([copy.buffer], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `chat-batch-${batch.index}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    });
  });
  root.querySelector("#rated-yes")?.addEventListener("click", () => {
    state.ratedAnswer = "yes";
    render();
  });
  root.querySelector("#rated-no")?.addEventListener("click", () => {
    state.ratedAnswer = "no";
    state.ratedConditions = [];
    state.increaseReview = null;
    render();
  });
  root.querySelector("#rated-add")?.addEventListener("click", () => {
    const name = (document.getElementById("rated-name") as HTMLInputElement | null)?.value.trim() ?? "";
    const diagnosticCode = (document.getElementById("rated-code") as HTMLInputElement | null)?.value.trim() ?? "";
    const percent = Number((document.getElementById("rated-percent") as HTMLInputElement | null)?.value ?? "");
    const effectiveDate = (document.getElementById("rated-date") as HTMLInputElement | null)?.value ?? "";
    const yearsRated = (document.getElementById("rated-years") as HTMLInputElement | null)?.value ?? "";
    if (!name || !Number.isFinite(percent)) {
      state.message = "Enter a condition name and the current percentage.";
      render();
      return;
    }
    state.ratedConditions = [...state.ratedConditions, { name, diagnosticCode, percent, effectiveDate, yearsRated }];
    state.increaseReview = null;
    render();
  });
  root.querySelector("#rated-review")?.addEventListener("click", () => {
    state.increaseReview = buildIncreaseReview(
      state.ratedConditions,
      state.outputs.map((file) => ({ fileName: file.name, text: file.redactedText })),
      new Date(),
      state.rules?.issueDate ?? "",
    );
    render();
  });
  root.querySelector("#print-review")?.addEventListener("click", () => {
    document.querySelectorAll("#increase-report details").forEach((node) => {
      (node as HTMLDetailsElement).open = true;
    });
    window.print();
  });
  root.querySelector("#download-review")?.addEventListener("click", () => {
    if (!state.increaseReview) return;
    const blob = new Blob([formatIncreaseReview(state.increaseReview)], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "increase_review.txt";
    a.click();
    URL.revokeObjectURL(url);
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
    const box = root.querySelector("#checked") as HTMLInputElement | null;
    box?.addEventListener("change", () => {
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
    bindPageDrawing(root);
    root.querySelector("#add-box")?.addEventListener("click", () => {
      if (state.draftBox) void addManualBox(state.draftBox);
    });
    root.querySelector("#undo-box")?.addEventListener("click", () => {
      const boxes = current.file.manual[current.pageIndex];
      if (boxes.length) void removeManualBox(boxes.length - 1);
    });
    root.querySelectorAll(".remove-box").forEach((button) => {
      button.addEventListener("click", () => {
        const index = Number((button as HTMLElement).dataset.index);
        void removeManualBox(index);
      });
    });
    root.querySelector("#redact-everywhere")?.addEventListener("click", () => {
      void redactEverywhere();
    });
  }
}

function bindPageDrawing(root: HTMLElement): void {
  const stage = root.querySelector("#page-stage") as HTMLElement | null;
  if (!stage) return;
  const point = (event: PointerEvent) => {
    const rect = stage.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
  };
  let start: { x: number; y: number } | null = null;
  stage.addEventListener("pointerdown", (event) => {
    start = point(event);
    state.draftBox = { x: start.x, y: start.y, w: 0, h: 0 };
    try {
      stage.setPointerCapture(event.pointerId);
    } catch {
      // Drawing still works if the browser will not capture the pointer.
    }
  });
  stage.addEventListener("pointermove", (event) => {
    if (!start) return;
    const now = point(event);
    state.draftBox = {
      x: Math.min(start.x, now.x),
      y: Math.min(start.y, now.y),
      w: Math.abs(now.x - start.x),
      h: Math.abs(now.y - start.y),
    };
    const draft = stage.querySelector(".draft") as HTMLElement | null;
    if (draft && state.draftBox) {
      draft.style.left = `${state.draftBox.x * 100}%`;
      draft.style.top = `${state.draftBox.y * 100}%`;
      draft.style.width = `${state.draftBox.w * 100}%`;
      draft.style.height = `${state.draftBox.h * 100}%`;
    }
  });
  stage.addEventListener("pointerup", () => {
    start = null;
    if (state.draftBox && state.draftBox.w > 0.01 && state.draftBox.h > 0.01) {
      void addManualBox(state.draftBox);
    }
  });
  stage.addEventListener("keydown", (event) => {
    const step = 0.02;
    if (!state.draftBox) state.draftBox = { x: 0.1, y: 0.1, w: 0.2, h: 0.06 };
    const box = state.draftBox;
    if (event.key === "Escape") {
      state.draftBox = null;
      render();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      void addManualBox(box);
      return;
    }
    const resize = event.shiftKey;
    if (event.key === "ArrowLeft") box[resize ? "w" : "x"] += resize ? -step : -step;
    else if (event.key === "ArrowRight") box[resize ? "w" : "x"] += step;
    else if (event.key === "ArrowUp") box[resize ? "h" : "y"] += resize ? -step : -step;
    else if (event.key === "ArrowDown") box[resize ? "h" : "y"] += step;
    else return;
    event.preventDefault();
    box.x = Math.min(0.98, Math.max(0, box.x));
    box.y = Math.min(0.98, Math.max(0, box.y));
    box.w = Math.min(1 - box.x, Math.max(0.02, box.w));
    box.h = Math.min(1 - box.y, Math.max(0.02, box.h));
    render();
    (document.getElementById("page-stage") as HTMLElement | null)?.focus();
  });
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
  const custom = document.getElementById("custom-model") as HTMLInputElement | null;
  if (key) state.apiKey = key.value;
  if (persist) state.persistKey = persist.checked;
  if (context) state.context = context.value;
  if (custom) state.customModel = custom.value;
}

function setTextSize(size: number): void {
  state.textSize = Math.min(24, Math.max(16, size));
  document.documentElement.style.fontSize = `${state.textSize}px`;
  try {
    localStorage.setItem("claim-prep-text-size", String(state.textSize));
  } catch {
    // Text size still applies for this visit.
  }
}

function chooseProvider(provider: ProviderId): void {
  state.provider = provider;
  state.model = defaultModel(provider).id;
  state.customModel = "";
  state.keyChecked = false;
  state.keyMessage = "";
  refreshEstimate();
  render();
}

async function beginOpenRouter(): Promise<void> {
  try {
    const callback = `${location.origin}${location.pathname}`;
    location.href = await startOpenRouterSignIn(callback);
  } catch (error) {
    state.message = error instanceof Error ? error.message : String(error);
    render();
  }
}

async function checkKey(): Promise<void> {
  captureAnalysisForm();
  const key = state.apiKey.trim();
  if (key.startsWith("sk-ant-")) state.provider = "anthropic";
  else if (key.startsWith("sk-or-")) state.provider = "openrouter";
  else if (key.startsWith("sk-")) state.provider = "openai";
  if (state.model && !MODELS.some((model) => model.id === state.model && model.provider === state.provider)) {
    state.model = defaultModel(state.provider).id;
  }
  const match = keyMatchesProvider(key, state.provider);
  if (!match.ok) {
    state.keyChecked = false;
    state.keyMessage = match.reason;
    render();
    return;
  }
  try {
    await validateProviderKey(state.provider, key);
    state.keyChecked = true;
    state.keyMessage = "Key accepted.";
  } catch (error) {
    state.keyChecked = false;
    state.keyMessage = error instanceof Error ? error.message : String(error);
  }
  render();
}

async function prepareChatBatches(): Promise<void> {
  captureAnalysisForm();
  if (!analysisUnlocked(allPages(), state.checked)) {
    state.message = "Chat batches stay locked until every output page is marked checked.";
    render();
    return;
  }
  const batches = await buildChatBatches(
    state.outputs.map((file) => ({ name: file.name, bytes: file.bytes, pageCount: file.pageCount })),
    state.files.map((file) => file.name),
    [state.context, ratedContext(state.ratedAnswer === "yes" ? state.ratedConditions : [])].filter(Boolean).join("\n\n"),
  );
  state.chatBatches = batches.map((batch) => ({ index: batch.index, prompt: batch.prompt, zip: zipChatBatch(batch) }));
  state.message = `${state.chatBatches.length} chat batch${state.chatBatches.length === 1 ? "" : "es"} ready.`;
  render();
}

function refreshEstimate(): void {
  const text = state.outputs.map((file) => file.redactedText).join("\n");
  if (!text) {
    state.estimate = null;
    state.estimateText = "Cost estimate appears after redaction.";
    return;
  }
  const estimate = estimateAnalysisCost(text, Math.max(state.outputs.length, 1), state.provider, activeModel());
  state.estimate = estimate;
  state.estimateText = `Model ${activeModel()}. Estimated input tokens: ${estimate.inputTokens}. Estimated output tokens: ${estimate.outputTokens}. Estimated cost: $${estimate.dollars.toFixed(2)}.`;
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
    state.message = "Enter an API key before analysis.";
    render();
    return;
  }
  if (!state.keyChecked) {
    state.message = "Check the key before analysis.";
    render();
    return;
  }
  refreshEstimate();
  state.busy = true;
  render();
  try {
    const client = createBrowserClient(state.provider);
    state.inventory = await runInventory(
      client,
      getApiKey(),
      state.outputs.map((file) => ({ name: file.name, pages: file.pageCount })),
      state.provider,
      activeModel(),
    );
    state.analysis = {
      claimAnalysis: "",
      nextBatch: 0,
      context: state.context,
      ratedContext: ratedContext(state.ratedAnswer === "yes" ? state.ratedConditions : []),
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
    state.analysis = await runNextBatch(createBrowserClient(state.provider), getApiKey(), state.analysis, state.provider, activeModel());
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
    state.message = "Enter an API key before exam prep.";
    render();
    return;
  }
  try {
    state.examPrep = await startExamPrep(createBrowserClient(state.provider), getApiKey(), state.analysis.claimAnalysis, state.provider, activeModel());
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
      createBrowserClient(state.provider),
      getApiKey(),
      state.analysis.claimAnalysis,
      state.examPrep,
      state.examAnswer,
      state.provider,
      activeModel(),
    );
    state.examAnswer = "";
  } catch (error) {
    state.message = error instanceof Error ? error.message : String(error);
  }
  render();
}

async function finishOAuthReturn(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const code = params.get("code");
  if (!code) return;
  try {
    const key = await finishOpenRouterSignIn(code, params.get("state"));
    state.provider = "openrouter";
    state.model = defaultModel("openrouter").id;
    state.apiKey = key;
    setApiKey(key, false);
    state.keyChecked = false;
    state.keyMessage = "OpenRouter sign-in finished. Check the key before analysis.";
    history.replaceState(null, "", `${location.pathname}#/kit/analysis`);
  } catch (error) {
    state.message = error instanceof Error ? error.message : String(error);
    history.replaceState(null, "", `${location.pathname}${location.hash}`);
  }
}

async function start(): Promise<void> {
  window.addEventListener("hashchange", () => render());
  try {
    const savedSize = Number(localStorage.getItem("claim-prep-text-size") || "18");
    if (savedSize) setTextSize(savedSize);
  } catch {
    setTextSize(18);
  }
  await finishOAuthReturn();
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
