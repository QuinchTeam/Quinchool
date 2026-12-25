import type { Metadata } from "next";

import {
  FlowCanvas,
  ReactFlowProvider,
} from "@/features/node-based-builder/components/flow-canvas";

export const metadata: Metadata = { title: "Node Based Flow - Quinchool" };

export default function Page() {
  return (
    <ReactFlowProvider>
      <FlowCanvas />
    </ReactFlowProvider>
  );
}
