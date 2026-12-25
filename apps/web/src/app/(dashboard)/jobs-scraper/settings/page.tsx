import type { Metadata } from "next";

import { ScraperSettingsForm } from "@/features/jobs-scraper";

export const metadata: Metadata = {
  title: "Jobs Scraper Settings - Quinchool",
};

export default function Page() {
  return (
    <main className="min-h-full">
      <ScraperSettingsForm />
    </main>
  );
}
