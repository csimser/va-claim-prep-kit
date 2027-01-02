import type { ProviderId } from "./providers";

export type ModelChoice = {
  id: string;
  label: string;
  provider: ProviderId;
  inputPerMTok: number;
  outputPerMTok: number;
  tested: boolean;
  source: string;
};

// Prices checked 2027-01-02.
// Anthropic: https://platform.claude.com/docs/en/about-claude/models/overview
// Sonnet 5.6 is $2 input / $10 output per million tokens.
// OpenAI: https://developers.openai.com/api/docs/pricing
// gpt-6.2-sol short-context standard rate is $2 input / $10 output per million tokens.
// OpenRouter catalog checked the same day at https://openrouter.ai/api/v1/models
// anthropic/claude-sonnet-5.6, openai/gpt-6.2-sol, google/gemini-4-neon.
export const MODELS: ModelChoice[] = [
  {
    id: "claude-sonnet-5-6",
    label: "Claude Sonnet 5.6",
    provider: "anthropic",
    inputPerMTok: 2,
    outputPerMTok: 10,
    tested: true,
    source: "https://platform.claude.com/docs/en/about-claude/models/overview",
  },
  {
    id: "gpt-6.2-sol",
    label: "GPT-6.2 Sol",
    provider: "openai",
    inputPerMTok: 2,
    outputPerMTok: 10,
    tested: false,
    source: "https://developers.openai.com/api/docs/pricing",
  },
  {
    id: "anthropic/claude-sonnet-5.6",
    label: "Claude Sonnet 5.6",
    provider: "openrouter",
    inputPerMTok: 2,
    outputPerMTok: 10,
    tested: false,
    source: "https://openrouter.ai/api/v1/models",
  },
  {
    id: "openai/gpt-6.2-sol",
    label: "GPT-6.2 Sol",
    provider: "openrouter",
    inputPerMTok: 2,
    outputPerMTok: 10,
    tested: false,
    source: "https://openrouter.ai/api/v1/models",
  },
  {
    id: "google/gemini-4-neon",
    label: "Gemini 4 Neon",
    provider: "openrouter",
    inputPerMTok: 3,
    outputPerMTok: 15,
    tested: false,
    source: "https://openrouter.ai/api/v1/models",
  },
];

export function defaultModel(provider: ProviderId): ModelChoice {
  const match = MODELS.find((model) => model.provider === provider);
  if (!match) throw new Error("no default model for this provider");
  return match;
}

export function modelById(id: string): ModelChoice | undefined {
  return MODELS.find((model) => model.id === id);
}
