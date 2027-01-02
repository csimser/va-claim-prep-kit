// Beta flags stay here so a live run can clear one provider without hunting the UI.
// Anthropic is the tested default and is not beta.
export type ProviderId = "anthropic" | "openai" | "openrouter";

export type ProviderConfig = {
  id: ProviderId;
  label: string;
  beta: boolean;
  recommended: boolean;
};

export const PROVIDERS: Record<ProviderId, ProviderConfig> = {
  anthropic: { id: "anthropic", label: "Anthropic", beta: false, recommended: true },
  openai: { id: "openai", label: "OpenAI", beta: true, recommended: false },
  openrouter: { id: "openrouter", label: "OpenRouter", beta: true, recommended: false },
};

export const BETA_NOTE = "Not yet tested with a live account. Anthropic is the tested option.";

export function betaLabel(id: ProviderId): string {
  return PROVIDERS[id].beta ? "Beta" : "";
}
