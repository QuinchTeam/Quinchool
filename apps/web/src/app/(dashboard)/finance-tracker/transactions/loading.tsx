import { AppHeader } from "@/components/shared/app-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  TextSkeleton,
  TransactionsLoading,
} from "@/features/finance-tracker/components/shared/finance-loading";

export default function Loading() {
  return (
    <div className="flex w-full min-w-0 flex-col gap-6 p-6" aria-busy="true">
      <AppHeader title="Transaction History">
        <TextSkeleton className="h-14 px-6" text="< Back to Finance Tracker" />
        <TextSkeleton className="h-14 px-6" text="+ Add transaction" />
      </AppHeader>
      <Card>
        <CardHeader>
          <CardTitle>Filter History</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <Skeleton className="h-14 sm:col-span-2" />
            {["wallet", "type", "period", "sort"].map((field) => (
              <Skeleton key={field} className="h-14" />
            ))}
          </div>
          <TextSkeleton
            className="text-sm"
            text="[] Hide transfers between wallets"
          />
        </CardContent>
      </Card>
      <section className="min-w-0 border-t">
        <TransactionsLoading />
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <TextSkeleton
          className="text-sm"
          text="Showing 1–20 of 000 transactions"
        />
        <div className="flex items-center gap-1">
          <TextSkeleton className="h-14 px-6" text="< Previous" />
          {[1, 2, 3].map((page) => (
            <Skeleton key={page} className="size-14" />
          ))}
          <TextSkeleton className="h-14 px-6" text="Next >" />
        </div>
      </div>
    </div>
  );
}
