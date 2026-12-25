import type { Metadata } from "next";

import { LaptopIcon } from "@phosphor-icons/react/dist/ssr/Laptop";
import { SectionCard, ConnectRunner } from "@/features/jobs-scraper";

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
