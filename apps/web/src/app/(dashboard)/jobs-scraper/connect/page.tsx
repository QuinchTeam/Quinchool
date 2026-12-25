import type { Metadata } from "next";

import { LaptopIcon } from "@phosphor-icons/react/dist/ssr/Laptop";
import { SectionCard } from "@/features/jobs-scraper/components/shared/section-card";
import { ConnectRunner } from "@/features/jobs-scraper/components/connect-runner";

export const metadata: Metadata = {
  title: "Connect device - Quinchool",
  referrer: "no-referrer",
};

export default function Page() {
  return (
    <main className="mx-auto max-w-lg p-6">
      <SectionCard icon={LaptopIcon} title="Connect device">
        <ConnectRunner />
      </SectionCard>
    </main>
  );
}
