import { WalletIcon } from "@phosphor-icons/react/dist/ssr/Wallet";
import { AppHeader } from "@/components/shared/app-header";
import {
  BalanceSkeleton,
  CashFlowSkeleton,
  TextSkeleton,
  TransactionsLoading,
  WalletsSkeleton,
} from "@/features/finance-tracker/components/shared/finance-loading";

export default function Loading() {
  return (
    <div className="flex w-full min-w-0 flex-col gap-8 p-6" aria-busy="true">
      <AppHeader
        icon={WalletIcon}
        title="Finance Tracker"
        description="Track your wallets, income, and spending in one place."
      >
        <TextSkeleton className="h-14 px-6" text="+ Add wallet" />
        <TextSkeleton className="h-14 px-6" text="⇆ Transfer" />
        <TextSkeleton className="h-14 px-6" text="+ Add transaction" />
      </AppHeader>
      <BalanceSkeleton />
      <section className="grid min-w-0 gap-4">
        <h2 className="text-lg font-semibold">Wallets</h2>
        <WalletsSkeleton />
      </section>
      <section className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Cash Flow</h2>
          <TextSkeleton
            className="h-12 px-3"
            text="Today This Week This Month This Year"
          />
        </div>
        <CashFlowSkeleton />
      </section>
      <section className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Recent Transactions</h2>
          <TextSkeleton className="h-12 px-5" text="View history >" />
        </div>
        <TransactionsLoading />
      </section>
    </div>
  );
}
