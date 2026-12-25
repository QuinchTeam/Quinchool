import type { Metadata } from "next";

import { JobsScraperHeader, JobSearch } from "@/features/jobs-scraper";

export const metadata: Metadata = { title: "Jobs Scraper - Quinchool" };

export default function Page() {
  return (
    <main className="min-h-full">
      <div className="px-6 pt-6">
        <JobsScraperHeader />
      </div>

      <JobSearch />
    </main>
  );
}
