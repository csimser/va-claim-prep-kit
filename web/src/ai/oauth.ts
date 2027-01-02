const VERIFIER_KEY = "claim-prep-or-verifier";
const STATE_KEY = "claim-prep-or-state";

export const OPENROUTER_AUTH_URL = "https://openrouter.ai/auth";
export const OPENROUTER_KEYS_URL = "https://openrouter.ai/api/v1/auth/keys";

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function randomToken(bytes = 32): string {
  const data = new Uint8Array(bytes);
  crypto.getRandomValues(data);
  return base64Url(data);
}

export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

export function oauthAvailable(): boolean {
  return location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
}

export async function startOpenRouterSignIn(callbackUrl: string): Promise<string> {
  const verifier = randomToken();
  const state = randomToken(16);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);
  const challenge = await codeChallenge(verifier);
  const url = new URL(OPENROUTER_AUTH_URL);
  url.searchParams.set("callback_url", callbackUrl);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  url.searchParams.set("key_label", "VA Claim Prep Kit");
  url.searchParams.set("limit", "10");
  return url.toString();
}

export async function finishOpenRouterSignIn(
  code: string,
  returnedState: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const verifier = sessionStorage.getItem(VERIFIER_KEY) ?? "";
  const expected = sessionStorage.getItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  if (!verifier) throw new Error("OpenRouter sign-in expired. Start again.");
  if (!expected || returnedState !== expected) throw new Error("OpenRouter sign-in did not match this browser session.");
  const response = await fetchImpl(OPENROUTER_KEYS_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      code,
      code_verifier: verifier,
      code_challenge_method: "S256",
    }),
  });
  if (!response.ok) throw new Error("OpenRouter did not return a key. Start sign-in again.");
  const data = await response.json() as { key?: string };
  if (!data.key) throw new Error("OpenRouter did not return a key. Start sign-in again.");
  return data.key;
}
