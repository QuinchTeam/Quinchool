import type { TextGenerationModelId } from "@/features/text-generation/models/ids";
import { TEXT_GENERATION_MODEL_IDS } from "@/features/text-generation/models/ids";

export const DEFAULT_TEXT_GENERATION_MODEL_ID =
  TEXT_GENERATION_MODEL_IDS.GPT_OSS_120B;

export interface TextGenerationModelConfig {
  description: string;
  id: TextGenerationModelId;
  name: string;
  providerCount: number;
}

export const TEXT_GENERATION_MODELS = [
  {
    id: TEXT_GENERATION_MODEL_IDS.GPT_OSS_120B,
    name: "GPT-OSS 120B",
    description: "General reasoning, planning, and coding.",
    providerCount: 2,
  },
  {
    id: TEXT_GENERATION_MODEL_IDS.GEMMA_4_31B,
    name: "Gemma 4 31B",
    description: "Detailed analysis of long documents and complex questions.",
    providerCount: 1,
  },
  {
    id: TEXT_GENERATION_MODEL_IDS.GEMMA_4_26B_A4B,
    name: "Gemma 4 26B (A4B)",
    description: "Lighter, faster open-weight Gemma model.",
    providerCount: 2,
  },
  {
    id: TEXT_GENERATION_MODEL_IDS.QWEN_3_8_27B,
    name: "Qwen 3.8 27B",
    description: "Open-weight all-rounder from Alibaba for chat and reasoning.",
    providerCount: 2,
  },
  {
    id: TEXT_GENERATION_MODEL_IDS.GLM_5_3,
    name: "Z.ai GLM 5.3",
    description: "Reasoning model for coding and complex software tasks.",
    providerCount: 1,
  },
  {
    id: TEXT_GENERATION_MODEL_IDS.GPT_OSS_20B,
    name: "GPT-OSS 20B",
    description: "Fast open-weight reasoning model.",
    providerCount: 2,
  },
] as const satisfies readonly TextGenerationModelConfig[];

export function getBackupModelName(
  requested?: string | null,
  served?: string | null,
) {
  if (!requested || !served || requested === served) return;
  return TEXT_GENERATION_MODELS.find((model) => model.id === served)?.name;
}
