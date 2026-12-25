import type { Metadata } from "next";

import { WrenchIcon } from "@phosphor-icons/react/dist/ssr/Wrench";
import { AppHeader } from "@/components/shared/app-header";
import { ToolGrid } from "@/features/tools/components/tool-grid";

export const metadata: Metadata = { title: "Tools - Quinchool" };

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <AppHeader
        icon={WrenchIcon}
        title="All Random Tools"
        description="Small tools that do not need a section of their own."
      />
      <ToolGrid />
    </div>
  );
}
