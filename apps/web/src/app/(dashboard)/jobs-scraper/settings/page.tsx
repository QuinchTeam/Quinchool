import type { Metadata } from "next";

import {
  LevelsSection,
  RolesSection,
  TechnologiesSection,
} from "@/features/jobs-scraper/components/settings/criteria-sections";
import { LocationsSection } from "@/features/jobs-scraper/components/settings/locations-section";
import { ScraperSettingsForm } from "@/features/jobs-scraper/components/settings/scraper-settings-form";

export const metadata: Metadata = {
  title: "Jobs Scraper Settings - Quinchool",
};

export default function Page() {
  return (
    <main className="min-h-full">
      <ScraperSettingsForm>
        <LocationsSection />
        <RolesSection />
        <LevelsSection />
        <TechnologiesSection />
      </ScraperSettingsForm>
    </main>
  );
}
