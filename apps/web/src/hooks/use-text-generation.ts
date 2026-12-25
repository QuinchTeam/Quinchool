"use client";

import { useMutation } from "@tanstack/react-query";

import type { GenerateTextResult } from "@/lib/ai/text-generation/types";
import type { TextGenerationValues } from "@/lib/ai/text-generation/validations";
import { apiUrl, readApiData, withCredentials } from "@/lib/api";
import { apiFetch, observeOperation } from "@/lib/observability/operation";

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
