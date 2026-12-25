import type { Metadata } from "next";

import { FinanceSession, TransactionHistory } from "@/features/finance-tracker";

export const metadata: Metadata = {
  title: "Finance Tracker Transactions - Quinchool",
};

export default function Page() {
  return (
    <FinanceSession>
      <TransactionHistory />
    </FinanceSession>
  );
}
