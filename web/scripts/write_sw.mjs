import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const dist = new URL("../dist", import.meta.url).pathname;

function walk(dir, files = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, files);
    else files.push(path);
  }
  return files;
}

const files = walk(dist)
  .map((path) => "/" + relative(dist, path).split("\\").join("/"))
  .filter((path) => path !== "/sw.js" && !path.endsWith(".map"))
  .sort();

const version = createHash("sha256").update(files.join("\n")).digest("hex").slice(0, 12);
const cacheName = `va-claim-prep-${version}`;

const source = `const CACHE = ${JSON.stringify(cacheName)};
const PRECACHE = ${JSON.stringify(["/", ...files], null, 2)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.hostname === "api.anthropic.com" || url.hostname === "api.openai.com" || url.hostname === "openrouter.ai") return;
  if (event.request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request).then((hit) => {
      if (hit) return hit;
      if (event.request.mode === "navigate") return caches.match("/index.html");
      return fetch(event.request);
    }),
  );
});
`;

writeFileSync(join(dist, "sw.js"), source);
console.log(`wrote sw.js cache=${cacheName} files=${files.length}`);
