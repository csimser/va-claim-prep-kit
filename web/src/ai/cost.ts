import {
  INPUT_PRICE_PER_MTOK,
  OUTPUT_PRICE_PER_MTOK,
  TOKENIZER_FACTOR,
} from "./model";

export type CostEstimate = {
  inputTokens: number;
  outputTokens: number;
  dollars: number;
};

export function estimateTokens(text: string): number {
  return Math.ceil((text.length / 4) * TOKENIZER_FACTOR);
}

export function estimateAnalysisCost(recordText: string, batchCount: number): CostEstimate {
  const recordTokens = estimateTokens(recordText);
  const overhead = 2500 * Math.max(batchCount, 1);
  const inputTokens = recordTokens + overhead;
  const outputTokens = Math.ceil(recordTokens * 0.25) + 1500 * Math.max(batchCount, 1);
  const dollars =
    (inputTokens / 1_000_000) * INPUT_PRICE_PER_MTOK +
    (outputTokens / 1_000_000) * OUTPUT_PRICE_PER_MTOK;
  return { inputTokens, outputTokens, dollars };
}
