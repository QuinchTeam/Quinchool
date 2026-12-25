import type { Metadata } from "next";

import { ResumeEditor } from "@/features/resume-builder/components/resume-editor";

export const metadata: Metadata = { title: "Resume Builder - Quinchool" };

export default function Page() {
  return (
    <div className="flex w-full flex-col items-start gap-6 xl:min-h-0 xl:flex-1 xl:flex-row">
      <ResumeEditor />
    </div>
  );
}
