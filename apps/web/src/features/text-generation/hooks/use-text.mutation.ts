"use client";

import { useMutation } from "@tanstack/react-query";
import { generateText } from "../api/text-generation.api";

export function useGenerateText() {
  return useMutation({ mutationFn: generateText });
}
