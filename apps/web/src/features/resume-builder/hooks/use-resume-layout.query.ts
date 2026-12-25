"use client";

import { useQuery } from "@tanstack/react-query";
import { resumeLayoutOptions } from "./resume-layout.query";

export function useResumeLayout() {
  return useQuery(resumeLayoutOptions);
}
