"use client";

import { useSession } from "@/shared/clients/auth";
import { emptyFilters, type JobListFilters } from "../matching/criteria";
import type { ScanOptions } from "../schemas/scan-options";
import { useJobsScraperStore } from "../store/use-jobs-scraper.store";

export function useScraperSettings() {
  const { data: session } = useSession();
  const userId = session?.user.id;
  const settings = useJobsScraperStore((state) => state.settings);
  const setSettings = useJobsScraperStore((state) => state.setSettings);
  const { filters, agents } =
    settings && settings.userId === userId
      ? settings
      : { filters: emptyFilters, agents: null };

  function setFilters(next: JobListFilters) {
    if (userId) setSettings({ userId, filters: next, agents });
  }

  function setAgents(next: ScanOptions) {
    if (userId) setSettings({ userId, filters, agents: next });
  }

  return { filters, setFilters, agents, setAgents, ready: !!userId };
}
