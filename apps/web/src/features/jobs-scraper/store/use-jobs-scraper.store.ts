import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { JobScraperConfig } from "../schemas/job-scraper-config";
import type { ScanOptions } from "../schemas/scan-options";

interface Settings {
  userId: string;
  filters: JobScraperConfig;
  agents: ScanOptions | null;
}

interface JobsScraperState {
  settings: Settings | null;
  setSettings: (settings: Settings) => void;
  // One resume generates at a time across every job section.
  generatingJobId: string | null;
  setGeneratingJobId: (id: string | null) => void;
}

export const useJobsScraperStore = create<JobsScraperState>()(
  persist(
    (set) => ({
      settings: null,
      setSettings: (settings) => set({ settings }),
      generatingJobId: null,
      setGeneratingJobId: (generatingJobId) => set({ generatingJobId }),
    }),
    {
      name: "jobs-scraper:settings",
      partialize: ({ settings }) => ({ settings }),
    },
  ),
);
