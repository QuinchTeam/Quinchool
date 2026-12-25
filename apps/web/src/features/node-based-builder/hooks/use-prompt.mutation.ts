"use client";

import { useMutation } from "@tanstack/react-query";

import { enhancePrompt } from "@/features/node-based-builder/api/enhance-prompt.api";

export function useEnhancePrompt() {
  return useMutation({ mutationFn: enhancePrompt });
}
