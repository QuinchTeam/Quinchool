export const TEXT_GENERATION_MODEL_IDS = {
  GPT_OSS_120B: "gpt-oss-120b",
  GEMMA_4_31B: "gemma-4-31b",
  GEMMA_4_26B_A4B: "gemma-4-26b-a4b",
  QWEN_3_8_27B: "qwen-3.8-27b",
  GLM_5_3: "glm-5.3",
  GPT_OSS_20B: "gpt-oss-20b",
} as const;

export const TEXT_GENERATION_PROVIDER_IDS = {
  CLOUDFLARE_WORKERS_AI: "cloudflare-workers-ai",
  OPENROUTER: "openrouter",
  GROQ: "groq",
} as const;

export type TextGenerationModelId =
  (typeof TEXT_GENERATION_MODEL_IDS)[keyof typeof TEXT_GENERATION_MODEL_IDS];

export type TextGenerationProviderId =
  (typeof TEXT_GENERATION_PROVIDER_IDS)[keyof typeof TEXT_GENERATION_PROVIDER_IDS];
