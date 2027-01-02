import { ANTHROPIC_MESSAGES_URL, ANTHROPIC_VERSION, DEFAULT_MODEL } from "./model";
import { defaultModel } from "./models";
import type { ProviderId } from "./providers";

export type ProviderRequest = {
  url: string;
  headers: Record<string, string>;
  body: unknown;
};

export type AnthropicRequest = {
  url: string;
  headers: Record<string, string>;
  body: {
    model: string;
    max_tokens: number;
    system: string;
    messages: Array<{ role: "user"; content: string }>;
  };
};

export type AnthropicResponse = {
  text: string;
};

export type MessagesClient = {
  create(request: ProviderRequest): Promise<AnthropicResponse>;
};

const ALLOWED_HOSTS = new Set(["api.anthropic.com", "api.openai.com", "openrouter.ai"]);

export function assertAllowedUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("analysis request URL is not allowed");
  }
  if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error("analysis requests may go only to api.anthropic.com, api.openai.com, or openrouter.ai");
  }
}

export function buildMessagesRequest(
  apiKey: string,
  system: string,
  userText: string,
): AnthropicRequest {
  return {
    url: ANTHROPIC_MESSAGES_URL,
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: {
      model: DEFAULT_MODEL,
      max_tokens: 4000,
      system,
      messages: [{ role: "user", content: userText }],
    },
  };
}

export function buildProviderRequest(
  provider: ProviderId,
  apiKey: string,
  model: string,
  system: string,
  userText: string,
): ProviderRequest {
  if (provider === "anthropic") {
    const request = buildMessagesRequest(apiKey, system, userText);
    request.body.model = model || DEFAULT_MODEL;
    return request;
  }
  if (provider === "openai") {
    return {
      url: "https://api.openai.com/v1/chat/completions",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: {
        model: model || defaultModel("openai").id,
        messages: [
          { role: "system", content: system },
          { role: "user", content: userText },
        ],
      },
    };
  }
  return {
    url: "https://openrouter.ai/api/v1/chat/completions",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: {
      model: model || defaultModel("openrouter").id,
      messages: [
        { role: "system", content: system },
        { role: "user", content: userText },
      ],
      // Checked 2027-01-02: https://openrouter.ai/docs/guides/features/zdr
      // provider.zdr true routes only to zero-data-retention endpoints.
      provider: { zdr: true },
    },
  };
}

function readText(provider: ProviderId, data: unknown): string {
  if (provider === "anthropic") {
    const content = (data as { content?: Array<{ type: string; text?: string }> }).content ?? [];
    return content.filter((part) => part.type === "text").map((part) => part.text ?? "").join("\n");
  }
  const choices = (data as { choices?: Array<{ message?: { content?: string } }> }).choices ?? [];
  return choices.map((choice) => choice.message?.content ?? "").join("\n");
}

function zdrFailure(status: number, body: string): boolean {
  const text = body.toLowerCase();
  return status >= 400 && (text.includes("zdr") || text.includes("data policy") || text.includes("no endpoints") || text.includes("zero data"));
}

export function createBrowserClient(provider: ProviderId = "anthropic"): MessagesClient {
  return {
    async create(request) {
      assertAllowedUrl(request.url);
      const response = await fetch(request.url, {
        method: "POST",
        headers: request.headers,
        body: JSON.stringify(request.body),
      });
      const raw = await response.text();
      if (!response.ok) {
        if (provider === "openrouter" && zdrFailure(response.status, raw)) {
          throw new Error("This model has no zero-data-retention endpoint. The request was not sent anywhere else.");
        }
        throw new Error(`The ${provider} request failed with HTTP ${response.status}`);
      }
      return { text: readText(provider, JSON.parse(raw)) };
    },
  };
}

export function createMockClient(
  reply: string,
  log: ProviderRequest[] = [],
): MessagesClient & { log: ProviderRequest[] } {
  return {
    log,
    async create(request) {
      assertAllowedUrl(request.url);
      log.push(request);
      return { text: reply };
    },
  };
}

export async function validateProviderKey(
  provider: ProviderId,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const url =
    provider === "anthropic"
      ? "https://api.anthropic.com/v1/models"
      : provider === "openai"
        ? "https://api.openai.com/v1/models"
        : "https://openrouter.ai/api/v1/key";
  assertAllowedUrl(url);
  const headers: Record<string, string> =
    provider === "anthropic"
      ? {
          "x-api-key": apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
          "anthropic-dangerous-direct-browser-access": "true",
        }
      : { authorization: `Bearer ${apiKey}` };
  const response = await fetchImpl(url, { method: "GET", headers });
  if (!response.ok) throw new Error("The key was not accepted. Check the key and try again.");
}
