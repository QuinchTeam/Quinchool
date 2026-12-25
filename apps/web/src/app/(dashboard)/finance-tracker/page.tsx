import type { Metadata } from "next";

import { FinanceSession, FinanceDashboard } from "@/features/finance-tracker";

export const metadata: Metadata = { title: "Finance Tracker - Quinchool" };

export default function Page() {
  return (
    <FinanceSession>
      <FinanceDashboard />
    </FinanceSession>
  );
}
