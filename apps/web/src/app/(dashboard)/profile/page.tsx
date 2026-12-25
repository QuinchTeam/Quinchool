import type { Metadata } from "next";

import { UserCircleIcon } from "@phosphor-icons/react/dist/ssr/UserCircle";
import { AppHeader } from "@/components/shared/app-header";
import { ProfileDetails } from "@/features/profile/components/profile-details";

export const metadata: Metadata = { title: "Profile - Quinchool" };

export default function Page() {
  return (
    <div className="flex w-full min-w-0 flex-col gap-8 p-6">
      <AppHeader
        title="Profile"
        icon={UserCircleIcon}
        description="Your corner of Quinchool. Make it feel like you."
      />
      <ProfileDetails />
    </div>
  );
}
