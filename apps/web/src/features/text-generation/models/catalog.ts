import type {
  TextGenerationModelId,
  TextGenerationProviderId,
} from "@/features/text-generation/models/ids";
import {
  TEXT_GENERATION_MODEL_IDS,
  TEXT_GENERATION_PROVIDER_IDS,
} from "@/features/text-generation/models/ids";

export const DEFAULT_TEXT_GENERATION_MODEL_ID =
  TEXT_GENERATION_MODEL_IDS.GPT_OSS_120B;

export interface TextGenerationModelConfig {
  description: string;
  id: TextGenerationModelId;
  name: string;
  providerModels: Partial<Record<TextGenerationProviderId, string>>;
}

export const TEXT_GENERATION_MODELS = [
  {
    id: TEXT_GENERATION_MODEL_IDS.GPT_OSS_120B,
    name: "GPT-OSS 120B",
    description: "General reasoning, planning, and coding.",
    providerModels: {
      [TEXT_GENERATION_PROVIDER_IDS.GROQ]: "openai/gpt-oss-120b",
      [TEXT_GENERATION_PROVIDER_IDS.CLOUDFLARE_WORKERS_AI]:
        "@cf/openai/gpt-oss-120b",
    },
  },
  {
    id: TEXT_GENERATION_MODEL_IDS.GEMMA_4_31B,
    name: "Gemma 4 31B",
    description: "Detailed analysis of long documents and complex questions.",
    providerModels: {
      [TEXT_GENERATION_PROVIDER_IDS.OPENROUTER]: "google/gemma-4-31b-it:free",
    },
  },
  {
    id: TEXT_GENERATION_MODEL_IDS.GEMMA_4_26B_A4B,
    name: "Gemma 4 26B (A4B)",
    description: "Lighter, faster open-weight Gemma model.",
    providerModels: {
      [TEXT_GENERATION_PROVIDER_IDS.OPENROUTER]:
        "google/gemma-4-26b-a4b-it:free",
      [TEXT_GENERATION_PROVIDER_IDS.CLOUDFLARE_WORKERS_AI]:
        "@cf/google/gemma-4-26b-a4b-it",
    },
  },
  {
    id: TEXT_GENERATION_MODEL_IDS.QWEN_3_8_27B,
    name: "Qwen 3.8 27B",
    description: "Open-weight all-rounder from Alibaba for chat and reasoning.",
    providerModels: {
      [TEXT_GENERATION_PROVIDER_IDS.GROQ]: "qwen/qwen3.8-27b",
      [TEXT_GENERATION_PROVIDER_IDS.CLOUDFLARE_WORKERS_AI]:
        "@cf/qwen/qwen3.8-27b",
    },
  },
  {
    id: TEXT_GENERATION_MODEL_IDS.GLM_5_3,
    name: "Z.ai GLM 5.3",
    description: "Reasoning model for coding and complex software tasks.",
    providerModels: {
      [TEXT_GENERATION_PROVIDER_IDS.OPENROUTER]: "z-ai/glm-5.3:free",
    },
  },
  {
    id: TEXT_GENERATION_MODEL_IDS.GPT_OSS_20B,
    name: "GPT-OSS 20B",
    description: "Fast open-weight reasoning model.",
    providerModels: {
      [TEXT_GENERATION_PROVIDER_IDS.GROQ]: "openai/gpt-oss-20b",
      [TEXT_GENERATION_PROVIDER_IDS.CLOUDFLARE_WORKERS_AI]:
        "@cf/openai/gpt-oss-20b",
    },
  },
] as const satisfies readonly TextGenerationModelConfig[];

export function getBackupModelName(
  requested?: string | null,
  served?: string | null,
) {
  if (!requested || !served || requested === served) return;
  return TEXT_GENERATION_MODELS.find((model) => model.id === served)?.name;
}

export function getTextGenerationModelConfig(
  modelId: TextGenerationModelId,
): TextGenerationModelConfig {
  const config = TEXT_GENERATION_MODELS.find((model) => model.id === modelId);

  if (!config) {
    throw new Error(`Unknown text-generation model: ${modelId}`);
  }

  return config;
}

export function getProviderModelId({
  modelId,
  providerId,
}: {
  modelId: TextGenerationModelId;
  providerId: TextGenerationProviderId;
}): string {
  const providerModelId =
    getTextGenerationModelConfig(modelId).providerModels[providerId];

  if (!providerModelId) {
    throw new Error(
      `No provider model configured for ${modelId} on ${providerId}`,
    );
  }

  return providerModelId;
}
