import type { Metadata } from "next";

import { AppHeader } from "@/shared/components/layout/app-header";
import { TextGenerationForm } from "@/features/text-generation";

export const metadata: Metadata = { title: "Text Generation - Quinchool" };

export default function Page() {
  return (
    <div className="flex max-w-2xl flex-col gap-6 p-6">
      <AppHeader title="Text Generation" />
      <TextGenerationForm />
    </div>
  );
}
