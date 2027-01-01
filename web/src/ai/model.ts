// Verified against Anthropic models docs on 2027-01-01.
// Claude Sonnet 5.6 API id: claude-sonnet-5-6
// Price used for estimates: $2 per million input tokens, $10 per million output tokens.
export const DEFAULT_MODEL = "claude-sonnet-5-6";
export const ANTHROPIC_MESSAGES_URL = "https://api.anthropic.com/v1/messages";
export const ANTHROPIC_VERSION = "2023-06-01";
export const INPUT_PRICE_PER_MTOK = 2;
export const OUTPUT_PRICE_PER_MTOK = 10;
export const TOKENIZER_FACTOR = 1.3;
