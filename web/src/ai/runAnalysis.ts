import { buildProviderRequest, type MessagesClient } from "./client";
import { batchPrompt, ANALYSIS_SYSTEM, inventoryPrompt } from "./prompt";
import type { ProviderId } from "./providers";
import { saveAnalysisState, type AnalysisState } from "./resume";

export async function runInventory(
  client: MessagesClient,
  apiKey: string,
  files: Array<{ name: string; pages: number }>,
  provider: ProviderId = "anthropic",
  model = "",
): Promise<string> {
  const request = buildProviderRequest(provider, apiKey, model, ANALYSIS_SYSTEM, inventoryPrompt(files));
  const response = await client.create(request);
  return response.text;
}

export async function runNextBatch(
  client: MessagesClient,
  apiKey: string,
  state: AnalysisState,
  provider: ProviderId = "anthropic",
  model = "",
): Promise<AnalysisState> {
  const batch = state.batches[state.nextBatch];
  if (!batch) return state;
  const request = buildProviderRequest(
    provider,
    apiKey,
    model,
    ANALYSIS_SYSTEM,
    batchPrompt(
      state.nextBatch + 1,
      state.batches.length,
      batch.fileName,
      batch.text,
      [state.context, state.ratedContext].filter(Boolean).join("\n\n"),
    ),
  );
  const response = await client.create(request);
  const next: AnalysisState = {
    ...state,
    claimAnalysis: `${state.claimAnalysis}\n\n## Batch ${state.nextBatch + 1}: ${batch.fileName}\n\n${response.text}`.trim(),
    nextBatch: state.nextBatch + 1,
  };
  await saveAnalysisState(next);
  return next;
}
