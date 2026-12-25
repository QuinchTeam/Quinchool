"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiUrl, readApiData, withCredentials } from "@/shared/clients/http";
import { apiFetch } from "@/shared/observability/operation";

interface Device {
  id: string;
  name: string;
  providers: string[];
  lastSeenAt: string | null;
  online: boolean;
}

const key = ["jobs-scraper", "runners"] as const;

async function runners<T>(path: string, method: string, body?: object) {
  const response = await apiFetch(apiUrl("/jobs-scraper/runners" + path), {
    ...withCredentials,
    method,
    ...(body && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    cache: "no-store",
  });
  return readApiData<T>(response, "Could not reach the runner service.");
}

export function useRunners() {
  const client = useQueryClient();
  const devices = useQuery({
    queryKey: key,
    queryFn: () => runners<Device[]>("", "GET"),
    refetchInterval: 10_000,
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      runners<void>("/" + encodeURIComponent(id), "DELETE"),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  return { devices, revoke };
}

export function useApproveRunner() {
  return useMutation({
    mutationFn: (challenge: string) =>
      runners<void>("/pairings", "POST", { challenge }),
    retry: false,
    gcTime: 0,
  });
}
