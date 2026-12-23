import type { Metadata } from "next";

import { ConnectRunner } from "@/features/jobs-scraper/components/connect-runner";

export const metadata: Metadata = {
  title: "Connect device - Quinchool",
  referrer: "no-referrer",
};

export default function Page() {
  return <ConnectRunner />;
}
