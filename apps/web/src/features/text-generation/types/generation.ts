import type {
  TextGenerationModelId,
  TextGenerationProviderId,
} from "../models/ids";
export interface GenerateTextParams {
  modelId?: TextGenerationModelId;
  prompt: string;
}

export interface ProviderGenerateTextParams {
  modelId: TextGenerationModelId;
  prompt: string;
}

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

export interface TextGenerationProviderAdapter {
  generateText(params: ProviderGenerateTextParams): Promise<GenerateTextResult>;
  providerId: TextGenerationProviderId;
}
