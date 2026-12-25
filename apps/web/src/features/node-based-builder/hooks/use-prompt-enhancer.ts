"use client";

import { useMutation } from "@tanstack/react-query";

import { enhancePrompt } from "@/features/node-based-builder/api/enhance-prompt";

export function usePromptEnhancer() {
  return useMutation({ mutationFn: enhancePrompt });
}
