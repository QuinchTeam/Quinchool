import type { Metadata } from "next";

import { ScanOptionsForm } from "@/features/jobs-scraper/components/scan-options-form";
import { JobsScraperHeader } from "@/features/jobs-scraper/components/jobs-scraper-header";
import { JobSearch } from "@/features/jobs-scraper/components/job-search";

export const metadata: Metadata = { title: "Jobs Scraper - Quinchool" };

export default function Page() {
  return (
    <main className="min-h-full">
      <div className="px-6 pt-6">
        <JobsScraperHeader />
      </div>

      <JobSearch>
        <ScanOptionsForm />
      </JobSearch>
    </main>
  );
}
