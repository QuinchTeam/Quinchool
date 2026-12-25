import type { Metadata } from "next";

import { FinanceSession } from "@/features/finance-tracker/components/finance-session";
import { TransactionHistory } from "@/features/finance-tracker/components/transaction-history";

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
