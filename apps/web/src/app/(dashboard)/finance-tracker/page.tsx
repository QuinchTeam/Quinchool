import type { Metadata } from "next";

import { FinanceSession } from "@/features/finance-tracker/components/finance-session";
import { FinanceDashboard } from "@/features/finance-tracker/components/finance-dashboard";

export const metadata: Metadata = { title: "Finance Tracker - Quinchool" };

export default function Page() {
  return (
    <FinanceSession>
      <FinanceDashboard />
    </FinanceSession>
  );
}
