import type { Metadata } from "next";
import { IdentificationCardIcon } from "@phosphor-icons/react/dist/ssr/IdentificationCard";

import { AppHeader } from "@/shared/components/layout/app-header";
import { CareerProfileForm } from "@/features/career-profile";

export const metadata: Metadata = { title: "Career Profile - Quinchool" };

export default function Page() {
  return (
    <div className="flex w-full min-w-0 flex-col gap-8 p-6">
      <AppHeader
        icon={IdentificationCardIcon}
        title="Career Profile"
        description="Your details, education, skills, and experience. Every resume is built from this."
      />
      <CareerProfileForm />
    </div>
  );
}
