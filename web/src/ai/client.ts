import { ANTHROPIC_MESSAGES_URL, ANTHROPIC_VERSION, DEFAULT_MODEL } from "./model";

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
  create(request: AnthropicRequest): Promise<AnthropicResponse>;
};

export function assertAllowedUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("analysis request URL is not allowed");
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== "api.anthropic.com") {
    throw new Error("analysis requests may go only to api.anthropic.com");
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

export function createBrowserClient(): MessagesClient {
  return {
    async create(request) {
      assertAllowedUrl(request.url);
      const response = await fetch(request.url, {
        method: "POST",
        headers: request.headers,
        body: JSON.stringify(request.body),
      });
      if (!response.ok) {
        throw new Error(`Anthropic request failed with HTTP ${response.status}`);
      }
      const data = await response.json() as {
        content?: Array<{ type: string; text?: string }>;
      };
      const text = (data.content ?? [])
        .filter((part) => part.type === "text")
        .map((part) => part.text ?? "")
        .join("\n");
      return { text };
    },
  };
}

export function createMockClient(
  reply: string,
  log: AnthropicRequest[] = [],
): MessagesClient & { log: AnthropicRequest[] } {
  return {
    log,
    async create(request) {
      assertAllowedUrl(request.url);
      log.push(request);
      return { text: reply };
    },
  };
}
