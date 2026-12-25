"use client";

import { useState } from "react";
import { emptyFilters } from "@/features/jobs-scraper/matching/criteria";
import { JobsScraperCriteria } from "@/features/jobs-scraper/components/jobs-scraper-criteria";
import { JobsScraperResults } from "@/features/jobs-scraper/components/jobs-scraper-results";

import { ScanOptionsForm } from "./scan-options-form";

export function JobSearch() {
  const [filters, setFilters] = useState(emptyFilters);
  return (
    <div className="grid w-full gap-8 px-6 py-6 lg:grid-cols-4">
      <aside className="grid min-w-0 content-start gap-6 lg:col-span-1">
        <ScanOptionsForm />
        <JobsScraperCriteria filters={filters} setFilters={setFilters} />
      </aside>

      <section className="min-w-0 lg:col-span-3">
        <JobsScraperResults filters={filters} setFilters={setFilters} />
      </section>
    </div>
  );
}
