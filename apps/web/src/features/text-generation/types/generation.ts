import type {
  TextGenerationModelId,
  TextGenerationProviderId,
} from "../models/ids";
export interface TextGenerationUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface GenerateTextResult {
  modelId: TextGenerationModelId;
  providerId: TextGenerationProviderId;
  providerModelId: string;
  text: string;
  usage?: TextGenerationUsage;
}
