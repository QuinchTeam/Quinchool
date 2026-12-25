import { Card, CardContent } from "@/shared/components/ui/card";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/utils/cn";

export function TextSkeleton({
  className,
  text,
}: {
  className?: string;
  text: string;
}) {
  return (
    <Skeleton
      aria-hidden
      className={cn("w-fit select-none text-transparent", className)}
    >
      {text}
    </Skeleton>
  );
}

export function BalanceSkeleton() {
  return (
    <Card>
      <CardContent className="grid gap-3">
        <TextSkeleton className="text-sm" text="Total Balance ··" />
        <TextSkeleton className="text-3xl font-semibold" text="₱00,000.00" />
        <TextSkeleton className="text-xs" text="2 wallets" />
      </CardContent>
    </Card>
  );
}

export function WalletsSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {[1, 2, 3].map((id) => (
        <div
          key={id}
          className="flex min-w-0 flex-col gap-4 rounded-md border border-t-4 bg-card p-4"
        >
          <div className="flex min-w-0 items-center gap-3">
            <Skeleton className="size-10 shrink-0" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <TextSkeleton className="font-semibold" text="Wallet name" />
              <TextSkeleton className="text-xs" text="Digital Bank" />
            </div>
            <Skeleton className="size-12 shrink-0" />
          </div>
          <TextSkeleton className="text-xl font-semibold" text="₱0,000.00" />
          <div className="mt-auto flex items-center justify-between gap-2">
            <TextSkeleton className="text-xs" text="0 transactions" />
            <div className="flex items-center gap-1">
              {[1, 2, 3].map((action) => (
                <Skeleton key={action} className="size-12" />
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

const CHART_BARS = [40, 65, 30, 80, 55, 20, 70, 45, 60, 35, 75, 50];

export function CashFlowSkeleton() {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {[1, 2].map((id) => (
          <Card key={id} variant="minimal" className="gap-2">
            <TextSkeleton className="text-sm" text="Earned This Month" />
            <TextSkeleton className="text-2xl font-semibold" text="₱0,000.00" />
          </Card>
        ))}
      </div>
      <div className="flex h-72 min-w-0 flex-col gap-3 rounded-md border bg-card p-5">
        <TextSkeleton className="text-xs" text="Income ·· Expense" />
        <div className="flex min-h-0 flex-1 items-end gap-1">
          {CHART_BARS.map((height, i) => (
            <Skeleton
              key={i}
              className="flex-1 rounded-b-none"
              style={{ height: `${height}%` }}
            />
          ))}
        </div>
        <TextSkeleton className="w-full text-xs" text="axis" />
      </div>
    </>
  );
}

export function TransactionsLoading() {
  return (
    <output className="grid" aria-label="Loading transactions">
      {[1, 2, 3, 4, 5].map((row) => (
        <div
          key={row}
          className="flex items-center gap-3 border-b py-4 last:border-b-0"
        >
          <Skeleton className="size-12 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col">
            <TextSkeleton
              className="text-sm font-medium"
              text="Transaction label"
            />
            <TextSkeleton
              className="mt-1 text-xs"
              text="Wallet name · Some notes here"
            />
          </div>
          <div className="flex shrink-0 flex-col items-end">
            <TextSkeleton
              className="text-base font-semibold"
              text="+₱0,000.00"
            />
            <TextSkeleton
              className="mt-1 text-xs"
              text="Oct 18, 2026, 9:00 PM"
            />
          </div>
        </div>
      ))}
    </output>
  );
}
