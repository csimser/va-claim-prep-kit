import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { unzipSync, strFromU8 } from "fflate";
import { buildProviderRequest, createMockClient, validateProviderKey } from "../src/ai/client";
import { detectKeyProvider, keyMatchesProvider } from "../src/ai/keyPrefix";
import { codeChallenge, finishOpenRouterSignIn, startOpenRouterSignIn } from "../src/ai/oauth";
import { BETA_NOTE, PROVIDERS } from "../src/ai/providers";
import { buildChatBatches, CHAT_MAX_FILES, CHAT_MAX_PAGES, zipChatBatch } from "../src/export/chatExport";
import { runInventory } from "../src/ai/runAnalysis";

describe("provider setup", () => {
  it("keeps Anthropic as the tested default and marks the other providers beta", () => {
    expect(PROVIDERS.anthropic.beta).toBe(false);
    expect(PROVIDERS.anthropic.recommended).toBe(true);
    expect(PROVIDERS.openai.beta).toBe(true);
    expect(PROVIDERS.openrouter.beta).toBe(true);
    expect(BETA_NOTE).toBe("Not yet tested with a live account. Anthropic is the tested option.");
  });

  it("detects key prefixes and rejects the wrong provider", () => {
    const sample = "abcdefghijklmnopqrstuvwxyz";
    const anthropic = ["sk", "ant", sample].join("-");
    const openrouter = ["sk", "or", sample].join("-");
    const openai = ["sk", "proj", sample].join("-");
    expect(detectKeyProvider(anthropic)).toEqual({ ok: true, provider: "anthropic" });
    expect(detectKeyProvider(openrouter)).toEqual({ ok: true, provider: "openrouter" });
    expect(detectKeyProvider(openai)).toEqual({ ok: true, provider: "openai" });
    expect(detectKeyProvider("password")).toMatchObject({ ok: false });
    expect(keyMatchesProvider(anthropic, "openai").ok).toBe(false);
  });

  it("builds mocked requests for each provider and sends zdr on OpenRouter", async () => {
    const anthropic = buildProviderRequest("anthropic", "k", "claude-sonnet-5-6", "system", "redacted");
    const openai = buildProviderRequest("openai", "k", "gpt-6.2-sol", "system", "redacted");
    const openrouter = buildProviderRequest("openrouter", "k", "anthropic/claude-sonnet-5.6", "system", "redacted");
    expect(anthropic.url).toBe("https://api.anthropic.com/v1/messages");
    expect(openai.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(openrouter.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(openrouter.body).toMatchObject({ provider: { zdr: true } });

    const client = createMockClient("ok");
    await runInventory(client, "k", [{ name: "records_redacted.pdf", pages: 1 }], "openai", "gpt-6.2-sol");
    expect(client.log[0].url).toBe("https://api.openai.com/v1/chat/completions");
    expect(JSON.stringify(client.log[0].body)).toContain("redacted");
  });

  it("accepts a key only when the validation call succeeds", async () => {
    const ok = (async () => new Response("{}", { status: 200 })) as typeof fetch;
    const bad = (async () => new Response("{}", { status: 401 })) as typeof fetch;
    await expect(validateProviderKey("anthropic", ["sk", "ant", "test"].join("-"), ok)).resolves.toBeUndefined();
    await expect(validateProviderKey("openai", ["sk", "proj", "test"].join("-"), bad)).rejects.toThrow("not accepted");
  });

  it("exchanges an OpenRouter code with the stored PKCE verifier", async () => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "sessionStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => { store.set(key, value); },
        removeItem: (key: string) => { store.delete(key); },
      },
    });
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: { protocol: "https:", hostname: "example.test" },
    });
    const url = await startOpenRouterSignIn("https://example.test/");
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe("https://openrouter.ai/auth");
    expect(parsed.searchParams.get("code_challenge_method")).toBe("S256");
    const verifier = store.get("claim-prep-or-verifier") ?? "";
    expect(parsed.searchParams.get("code_challenge")).toBe(await codeChallenge(verifier));
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.code).toBe("abc");
      expect(body.code_verifier).toBe(verifier);
      return new Response(JSON.stringify({ key: ["sk", "or", "returned"].join("-") }), { status: 200 });
    }) as typeof fetch;
    const key = await finishOpenRouterSignIn("abc", parsed.searchParams.get("state"), fetchImpl);
    expect(key).toBe(["sk", "or", "returned"].join("-"));
  });

  it("splits chat batches to the published limits and keeps originals out", async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < CHAT_MAX_PAGES + 2; i++) doc.addPage();
    const bytes = await doc.save();
    const batches = await buildChatBatches(
      [{ name: "records_redacted.pdf", bytes, pageCount: CHAT_MAX_PAGES + 2 }],
      ["records.pdf"],
      "Branch: Navy",
    );
    expect(batches.length).toBe(1);
    expect(batches[0].files.length).toBeLessThanOrEqual(CHAT_MAX_FILES);
    expect(batches[0].files.every((file) => file.name.includes("redacted"))).toBe(true);
    expect(batches[0].prompt).toContain("Branch: Navy");
    expect(batches[0].prompt).not.toContain("records.pdf");
    const zip = unzipSync(zipChatBatch(batches[0]));
    expect(strFromU8(zip["PROMPT.txt"])).toContain("already redacted");
    expect(Object.keys(zip).some((name) => name === "records.pdf")).toBe(false);
  });
});
