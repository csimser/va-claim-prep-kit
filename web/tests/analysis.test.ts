import { describe, expect, it } from "vitest";
import { createMockClient, assertAllowedUrl, buildMessagesRequest } from "../src/ai/client";
import { estimateAnalysisCost } from "../src/ai/cost";
import { DEFAULT_MODEL } from "../src/ai/model";
import { redactPlainText, textContainsIdentifier } from "../src/ai/redactedText";
import { runInventory, runNextBatch } from "../src/ai/runAnalysis";
import { keyIsPersisted, setApiKey } from "../src/ai/keyStore";
import { loadAnalysisState } from "../src/ai/resume";
import { FIXTURE_IDENTITY } from "../src/fixtures";

describe("analysis gates", () => {
  it("uses the verified Sonnet model id", () => {
    expect(DEFAULT_MODEL).toBe("claude-sonnet-5-6");
  });

  it("keeps the API key out of storage unless the user opts in", () => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    });
    setApiKey("secret-key", false);
    expect(keyIsPersisted()).toBe(false);
    setApiKey("secret-key", true);
    expect(keyIsPersisted()).toBe(true);
  });

  it("allows only the three analysis hosts", () => {
    expect(() => assertAllowedUrl("https://api.anthropic.com/v1/messages")).not.toThrow();
    expect(() => assertAllowedUrl("https://api.openai.com/v1/chat/completions")).not.toThrow();
    expect(() => assertAllowedUrl("https://openrouter.ai/api/v1/chat/completions")).not.toThrow();
    expect(() => assertAllowedUrl("https://example.com/v1/messages")).toThrow();
    expect(() => assertAllowedUrl("https://openrouter.ai.example.com/api")).toThrow();
  });

  it("shows a cost estimate before any call", () => {
    const estimate = estimateAnalysisCost("knee pain noted on exam. ".repeat(40), 2);
    expect(estimate.inputTokens).toBeGreaterThan(0);
    expect(estimate.dollars).toBeGreaterThan(0);
  });

  it("sends only redacted text through the mocked client", async () => {
    const raw = "Patient Testerman SSN 123-45-6789 reports knee pain on 06/07/1985.";
    const redacted = redactPlainText(raw, FIXTURE_IDENTITY);
    expect(textContainsIdentifier(redacted, FIXTURE_IDENTITY)).toBe(false);

    const client = createMockClient("inventory complete");
    await runInventory(client, "test-key", [{ name: "records_redacted.pdf", pages: 1 }]);
    const state = await runNextBatch(client, "test-key", {
      claimAnalysis: "",
      nextBatch: 0,
      context: "Branch: Navy",
      batches: [{ fileName: "records_redacted.pdf", text: redacted }],
    });

    expect(state.nextBatch).toBe(1);
    const resumed = await loadAnalysisState();
    expect(resumed?.nextBatch).toBe(1);
    expect(resumed?.claimAnalysis).toContain("inventory complete");
    expect(client.log).toHaveLength(2);
    for (const request of client.log) {
      expect(request.url).toBe("https://api.anthropic.com/v1/messages");
      expect((request.body as { model: string }).model).toBe("claude-sonnet-5-6");
      const payload = JSON.stringify(request.body);
      expect(payload).not.toContain("Testerman");
      expect(payload).not.toContain("123-45-6789");
      expect(payload).not.toContain("123456789");
    }
    expect(JSON.stringify(client.log[1].body)).toContain("knee pain");
  });

  it("builds a request aimed at the Anthropic messages endpoint", () => {
    const request = buildMessagesRequest("k", "system", "redacted text only");
    expect(request.url).toBe("https://api.anthropic.com/v1/messages");
    expect(request.headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
  });
});
