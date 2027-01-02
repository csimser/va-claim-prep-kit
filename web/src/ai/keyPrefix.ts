import type { ProviderId } from "./providers";

export type PrefixResult =
  | { ok: true; provider: ProviderId }
  | { ok: false; reason: string };

export function detectKeyProvider(raw: string): PrefixResult {
  const key = raw.trim();
  if (!key) return { ok: false, reason: "Paste a key first." };
  if (/\s/.test(key) || key.length < 20) {
    return { ok: false, reason: "That does not look like an API key. An API key is a long secret, not a password." };
  }
  if (key.startsWith("sk-ant-")) return { ok: true, provider: "anthropic" };
  if (key.startsWith("sk-or-")) return { ok: true, provider: "openrouter" };
  if (key.startsWith("sk-proj-") || key.startsWith("sk-")) return { ok: true, provider: "openai" };
  return { ok: false, reason: "That key does not start with sk-ant-, sk-or-, or sk-. Check that you copied the API key." };
}

export function keyMatchesProvider(raw: string, provider: ProviderId): PrefixResult {
  const detected = detectKeyProvider(raw);
  if (!detected.ok) return detected;
  if (detected.provider !== provider) {
    return { ok: false, reason: `This key belongs to ${detected.provider}, not ${provider}.` };
  }
  return detected;
}
