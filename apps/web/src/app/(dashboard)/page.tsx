import type { Metadata } from "next";
import {
  DashboardGreeting,
  DashboardStats,
  JumpBackIn,
  NewJobMatches,
  RecentTransactions,
} from "@/features/dashboard";

export const metadata: Metadata = { title: "Dashboard - Quinchool" };

export default function Page() {
  return (
    <div className="flex w-full min-w-0 flex-col gap-8 p-6">
      <DashboardGreeting />
      <DashboardStats />
      <div className="grid gap-4 lg:grid-cols-2">
        <RecentTransactions />
        <NewJobMatches />
      </div>
      <JumpBackIn />
    </div>
  );
}
