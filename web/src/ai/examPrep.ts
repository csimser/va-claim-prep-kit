import { buildProviderRequest, type MessagesClient } from "./client";
import type { ProviderId } from "./providers";

export const EXAM_PREP_SYSTEM = `You help the user prepare for VA Compensation and Pension exams.

Never coach the user to exaggerate, embellish, or invent a symptom.
Never tell the user what to say to reach a percentage.
Ask symptom questions first, then wait. Do not show a rating tier and then ask if the user has those symptoms.
Describe your worst days, not your best days. Rating criteria are written around how a condition limits the user when it is active. If the user only describes a good day, that is what gets documented. Both are true. Make sure the bad days are on the record too.
Do not minimize, and do not exaggerate.
This is not a rating decision and not a substitute for an accredited VSO.`;

export function examPrepStartPrompt(claimAnalysis: string): string {
  return [
    "Read the claim analysis below.",
    "List the documented conditions.",
    "Then start the first condition: state the evidence trail, quote the rating criteria if you can from the bundled snapshot notes, and ask the symptom questions.",
    "Ask about frequency, duration, severity at its worst and on an ordinary day, and functional limits.",
    "Then stop and wait for the user's answers.",
    "",
    "Claim analysis:",
    claimAnalysis,
  ].join("\n");
}

export function examPrepAnswerPrompt(claimAnalysis: string, prior: string, answer: string): string {
  return [
    "Continue exam prep.",
    "The user answered in their own words. Do not rewrite those answers into suggested phrasing.",
    "Say which documented facts those answers match. If the answers and the records differ, say so.",
    "Then ask the next questions or move to the next condition, and stop.",
    "",
    "Claim analysis:",
    claimAnalysis,
    "",
    "Earlier exam prep:",
    prior,
    "",
    "User answer:",
    answer,
  ].join("\n");
}

export async function startExamPrep(
  client: MessagesClient,
  apiKey: string,
  claimAnalysis: string,
  provider: ProviderId = "anthropic",
  model = "",
): Promise<string> {
  if (!claimAnalysis.trim()) throw new Error("exam prep needs a completed claim analysis");
  const response = await client.create(
    buildProviderRequest(provider, apiKey, model, EXAM_PREP_SYSTEM, examPrepStartPrompt(claimAnalysis)),
  );
  return response.text;
}

export async function continueExamPrep(
  client: MessagesClient,
  apiKey: string,
  claimAnalysis: string,
  prior: string,
  answer: string,
  provider: ProviderId = "anthropic",
  model = "",
): Promise<string> {
  const response = await client.create(
    buildProviderRequest(provider, apiKey, model, EXAM_PREP_SYSTEM, examPrepAnswerPrompt(claimAnalysis, prior, answer)),
  );
  return response.text;
}
