import type { TextGenerationModelId } from "@/features/text-generation";
import { apiUrl, readApiData, withCredentials } from "@/shared/clients/http";
import { apiFetch, observeOperation } from "@/shared/observability/operation";

export type PromptEnhancerInput = {
  modelId: TextGenerationModelId;
  prompt: string;
};

export type PromptEnhancerResult = {
  enhancedPrompt: string;
};

export async function enhancePrompt(
  input: PromptEnhancerInput,
): Promise<PromptEnhancerResult> {
  return observeOperation("prompt-enhancer.request", async () => {
    const response = await apiFetch(
      apiUrl("/text-generation/prompt-enhancements"),
      {
        ...withCredentials,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
    );
    return readApiData<PromptEnhancerResult>(
      response,
      "Failed to enhance prompt",
    );
  });
}
