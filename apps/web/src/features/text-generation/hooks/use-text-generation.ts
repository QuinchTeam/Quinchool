"use client";

import { useMutation } from "@tanstack/react-query";

import type { GenerateTextResult } from "@/features/text-generation/types/generation";
import type { TextGenerationValues } from "@/features/text-generation/schemas/text-generation";
import { apiUrl, readApiData, withCredentials } from "@/shared/clients/http";
import { apiFetch, observeOperation } from "@/shared/observability/operation";

async function generateText(
  input: TextGenerationValues,
): Promise<GenerateTextResult> {
  return observeOperation("text-generation.request", async () => {
    const response = await apiFetch(apiUrl("/text-generation/generations"), {
      ...withCredentials,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return readApiData<GenerateTextResult>(response, "Failed to generate text");
  });
}

export function useTextGeneration() {
  return useMutation({ mutationFn: generateText });
}
