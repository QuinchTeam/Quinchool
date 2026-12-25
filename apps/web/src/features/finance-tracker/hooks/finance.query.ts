import { queryOptions } from "@tanstack/react-query";
import { requestTransactionPage } from "../api/transactions.api";
import { financeRequest } from "../api/finance.api";
import type {
  FinanceOverview,
  FinanceSummary,
  SummaryPeriod,
  TransactionFilters,
  TransactionLabel,
  TransactionType,
} from "../types/finance";

export const financeKey = (scope: string) =>
  ["finance-tracker", scope] as const;

export interface TransactionPageInput {
  filters?: TransactionFilters;
  page?: number;
  limit?: number;
}

export function overviewOptions(scope: string) {
  return queryOptions({
    queryKey: [...financeKey(scope), "overview"] as const,
    queryFn: ({ signal }) => financeRequest<FinanceOverview>("", { signal }),
    staleTime: 30_000,
  });
}

export function transactionsOptions(
  scope: string,
  { filters = {}, page = 1, limit = 20 }: TransactionPageInput = {},
) {
  return queryOptions({
    queryKey: [
      ...financeKey(scope),
      "transactions",
      filters,
      page,
      limit,
    ] as const,
    queryFn: ({ signal }) =>
      requestTransactionPage(filters, page, limit, { signal }),
    staleTime: 30_000,
    placeholderData: (previous, query) =>
      query?.queryKey[1] === scope ? previous : undefined,
  });
}

export function summaryOptions(scope: string, period: SummaryPeriod) {
  return queryOptions({
    queryKey: [...financeKey(scope), "summary", period] as const,
    queryFn: ({ signal }) =>
      financeRequest<FinanceSummary>(`/summary?period=${period}`, { signal }),
    staleTime: 30_000,
  });
}

export function labelsOptions(
  scope: string,
  type: TransactionType,
  search: string,
) {
  return queryOptions({
    queryKey: [...financeKey(scope), "labels", type, search] as const,
    queryFn: ({ signal }) =>
      financeRequest<TransactionLabel[]>(
        `/labels?${new URLSearchParams({ type, search })}`,
        { signal },
      ),
    staleTime: 60_000,
  });
}
