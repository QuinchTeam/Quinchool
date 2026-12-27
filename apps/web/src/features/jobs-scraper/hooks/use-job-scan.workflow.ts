"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ApiError } from "@/shared/clients/http";
import { selectedAgents, canScan } from "../schemas/scan-options";
import { useStartScan } from "./use-jobs-scraper.mutation";
import { useRunners } from "./use-runners.query";
import { useScraperSettings } from "./use-scraper-settings.workflow";

export function useJobScan() {
  const router = useRouter();
  const { agents, ready } = useScraperSettings();
  const devices = useRunners({ enabled: false });
  const scan = useStartScan();

  function showSettings() {
    toast.info("Connect and select an online agent before scanning.", {
      action: {
        label: "Settings",
        onClick: () => router.push("/jobs-scraper/settings"),
      },
    });
  }

  async function startScan() {
    if (scan.isPending || devices.isFetching || !ready) return;
    if (agents && !agents.providers.length) {
      showSettings();
      return;
    }
    const { data, error } = await devices.refetch({ cancelRefetch: false });
    if (error || !data) {
      toast.info("Couldn’t check connected agents. Try again.");
      return;
    }
    const selection = selectedAgents(data, agents);
    if (!canScan(data, selection)) {
      showSettings();
      return;
    }
    scan.mutate(selection, {
      onError: (error) => {
        if (error instanceof ApiError && error.status === 422) {
          showSettings();
        }
      },
    });
  }

  return { startScan, checkingAgents: !ready || devices.isFetching };
}
