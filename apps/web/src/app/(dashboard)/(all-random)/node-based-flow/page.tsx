import type { Metadata } from "next";

import { FlowCanvas } from "@/features/node-based-builder";

export const metadata: Metadata = { title: "Node Based Flow - Quinchool" };

export default function Page() {
  return <FlowCanvas />;
}
