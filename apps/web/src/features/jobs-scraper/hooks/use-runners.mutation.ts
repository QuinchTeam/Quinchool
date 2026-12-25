"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { runnersOptions } from "./runners.query";
import { runners } from "../api/runners.api";

export function useRevokeRunner() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      runners<void>("/" + encodeURIComponent(id), { method: "DELETE" }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: runnersOptions.queryKey }),
  });
}

export function useApproveRunner() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (challenge: string) =>
      runners<void>("/pairings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge }),
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: runnersOptions.queryKey }),
    retry: false,
    gcTime: 0,
  });
}
