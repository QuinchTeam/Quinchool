import type { Metadata } from "next";

import { ResumeTailor } from "@/features/resume-builder/components/resume-tailor";

export const metadata: Metadata = { title: "Resume Tailor - Quinchool" };

export default function Page() {
  return (
    <div className="flex w-full flex-col items-start gap-6 xl:min-h-0 xl:flex-1 xl:flex-row">
      <ResumeTailor />
    </div>
  );
}
