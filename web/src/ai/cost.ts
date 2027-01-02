import { TOKENIZER_FACTOR } from "./model";
import { defaultModel, modelById } from "./models";
import type { ProviderId } from "./providers";

export type CostEstimate = {
  inputTokens: number;
  outputTokens: number;
  dollars: number;
};

export function estimateTokens(text: string): number {
  return Math.ceil((text.length / 4) * TOKENIZER_FACTOR);
}

export function estimateAnalysisCost(
  recordText: string,
  batchCount: number,
  provider: ProviderId = "anthropic",
  modelId?: string,
): CostEstimate {
  const model = (modelId && modelById(modelId)) || defaultModel(provider);
  const recordTokens = estimateTokens(recordText);
  const overhead = 2500 * Math.max(batchCount, 1);
  const inputTokens = recordTokens + overhead;
  const outputTokens = Math.ceil(recordTokens * 0.25) + 1500 * Math.max(batchCount, 1);
  const dollars =
    (inputTokens / 1_000_000) * model.inputPerMTok +
    (outputTokens / 1_000_000) * model.outputPerMTok;
  return { inputTokens, outputTokens, dollars };
}
