import type { Metadata } from "next";

import { AppHeader } from "@/components/shared/app-header";
import { TextGenerationForm } from "@/features/text-generation/components/text-generation-form";

export const metadata: Metadata = { title: "Text Generation - Quinchool" };

export default function Page() {
  return (
    <div className="flex max-w-2xl flex-col gap-6 p-6">
      <AppHeader title="Text Generation" />
      <TextGenerationForm />
    </div>
  );
}
