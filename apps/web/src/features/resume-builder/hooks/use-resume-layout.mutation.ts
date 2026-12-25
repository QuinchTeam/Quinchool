"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { resumeLayoutOptions } from "./resume-layout.query";
import {
  requestResumeLayout,
  type ResumeLayout,
} from "../api/resume-layout.api";

export function useSaveResumeLayout(onError: (error: Error) => void) {
  const client = useQueryClient();
  return useMutation({
    scope: { id: "resume-layout" },
    onError,
    mutationFn: (layout: ResumeLayout) =>
      requestResumeLayout({ method: "PUT", body: JSON.stringify(layout) }),
    onSuccess: async (layout) => {
      const { queryKey } = resumeLayoutOptions;
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData(queryKey, layout);
    },
  });
}
