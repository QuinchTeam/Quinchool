"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiUrl, readApiData, withCredentials } from "@/lib/api";
import { apiFetch } from "@/lib/observability/operation";

interface Device {
  id: string;
  name: string;
  providers: string[];
  lastSeenAt: string | null;
  online: boolean;
}

const key = ["jobs-scraper", "runners"] as const;

async function runners<T>(path: string, method: string) {
  const response = await apiFetch(apiUrl("/jobs-scraper/runners" + path), {
    ...withCredentials,
    method,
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
  const pair = useMutation({
    mutationFn: () =>
      runners<{ code: string; expiresAt: string }>("/pairings", "POST"),
    gcTime: 0,
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      runners<void>("/" + encodeURIComponent(id), "DELETE"),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  return { devices, pair, revoke };
}
