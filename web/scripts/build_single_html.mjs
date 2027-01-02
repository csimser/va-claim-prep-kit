import { build } from "esbuild";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "test_output");
const outFile = join(outDir, "va-claim-prep.html");

function b64(path) {
  return readFileSync(path).toString("base64");
}

const bundled = await build({
  absWorkingDir: root,
  entryPoints: ["src/ui/app.ts"],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2020",
  write: false,
  loader: { ".css": "text" },
  define: { "import.meta.url": '"file:///va-claim-prep.html"' },
});

let css = readFileSync(join(root, "src/ui/styles.css"), "utf8");
css = css.replace(/url\("\/fonts\/([^"]+)"\)/g, (_match, name) => {
  const bytes = readFileSync(join(root, "public/fonts", name));
  return `url("data:font/woff2;base64,${bytes.toString("base64")}")`;
});
const pdfWorker = b64(join(root, "node_modules/pdfjs-dist/build/pdf.worker.min.mjs"));
const trained = gunzipSync(readFileSync(join(root, "public/tesseract/eng.traineddata.gz")));
const trainedB64 = trained.toString("base64");
const tessWorker = b64(join(root, "public/tesseract/worker.min.js"));
const tessCore = b64(join(root, "public/tesseract/tesseract-core-simd-lstm.wasm.js"));
const snapshot = JSON.parse(readFileSync(join(root, "public/rules/snapshot.json"), "utf8"));
const sections = {};
for (const name of readdirSync(join(root, "public/rules/sections"))) {
  if (name.endsWith(".xml")) sections[name] = readFileSync(join(root, "public/rules/sections", name), "utf8");
}

const boot = `
function bytesFromB64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function dataUrl(b64, type) {
  return "data:" + type + ";base64," + b64;
}
window.__PDF_WORKER_SRC__ = dataUrl(${JSON.stringify(pdfWorker)}, "text/javascript");
window.__OCR_ASSETS__ = {
  workerPath: dataUrl(${JSON.stringify(tessWorker)}, "text/javascript"),
  corePath: dataUrl(${JSON.stringify(tessCore)}, "text/javascript") + "#.js",
  langPath: "data:application/octet-stream;base64," + ${JSON.stringify(trainedB64)} + "#",
  gzip: false,
  cacheMethod: "none",
  workerBlobURL: false,
};
window.__RULES__ = ${JSON.stringify({ snapshot, sections })};
const theme = new URLSearchParams(location.search).get("theme");
if (theme === "a" || theme === "b" || theme === "c" || theme === "d") {
  document.documentElement.dataset.theme = theme;
}
`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VA Claim Prep Kit</title>
<style>${css}</style>
</head>
<body>
<main id="app"></main>
<script>${boot}</script>
<script>${bundled.outputFiles[0].text}</script>
</body>
</html>
`;

mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, html);
console.log(outFile, Buffer.byteLength(html));
