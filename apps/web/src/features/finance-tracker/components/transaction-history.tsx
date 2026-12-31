"use client";

import { AppHeader } from "@/shared/components/layout/app-header";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/ssr/CaretLeft";
import { AppIcon } from "@/shared/components/ui/icon";
import Link from "next/link";
import { Button } from "@/shared/components/ui/button";
import { useTransactions } from "@/features/finance-tracker/hooks/use-transactions.query";
import { useFinanceTrackerStore } from "@/features/finance-tracker/store/use-finance-tracker.store";
import { ErrorState } from "@/shared/components/feedback/error-state";
import { ListPagination } from "@/shared/components/layout/list-pagination";
import { HistoryFilters } from "./transactions/history-filters";
import { TransactionDialog } from "./transactions/transaction-dialog";
import { TransactionsLoading } from "./shared/finance-loading";
import { TransactionList } from "./transactions/transaction-list";

export function TransactionHistory() {
  const filters = useFinanceTrackerStore((state) => state.filters);
  const page = useFinanceTrackerStore((state) => state.page);
  const setPage = useFinanceTrackerStore((state) => state.setPage);
  const query = useTransactions({ filters, page });
  const data = query.data;

  return (
    <div className="flex w-full min-w-0 flex-col gap-6 p-6">
      <AppHeader title="Transaction History">
        <Button
          nativeButton={false}
          variant="outline"
          render={<Link href="/finance-tracker" />}
        >
          <AppIcon icon={CaretLeftIcon} />
          Back to Finance Tracker
        </Button>
        <TransactionDialog />
      </AppHeader>
      <HistoryFilters />
      <section
        aria-label="Transaction history"
        aria-busy={query.isFetching}
        className="min-w-0 border-t has-data-[slot=empty]:pt-6"
      >
        {query.error && (
          <ErrorState
            error={query.error}
            retry={() => {
              void query.refetch();
            }}
          />
        )}
        {query.isPending ? (
          <TransactionsLoading />
        ) : (
          query.data && <TransactionList transactions={query.data.items} />
        )}
      </section>
      {data && data.total > 0 && (
        <ListPagination
          noun="transaction"
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          pageCount={data.pageCount}
          busy={query.isFetching}
          onPage={setPage}
        />
      )}
    </div>
  );
}
