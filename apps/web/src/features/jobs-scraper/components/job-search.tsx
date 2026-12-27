"use client";

import { JobsScraperResults } from "./jobs-scraper-results";
import { useScraperSettings } from "../hooks/use-scraper-settings.workflow";

export function JobSearch() {
  const { filters, setFilters } = useScraperSettings();
  return (
    <section className="min-w-0 p-6">
      <JobsScraperResults filters={filters} setFilters={setFilters} />
    </section>
  );
}
