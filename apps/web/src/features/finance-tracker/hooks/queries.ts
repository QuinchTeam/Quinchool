import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { requestTransactionPage } from "../api/transactions";
import { financeRequest } from "../api/finance";
import type {
  FinanceOverview,
  FinanceSummary,
  SummaryPeriod,
  TransactionFilters,
} from "../types/finance";

export const financeKeys = {
  all: (userId: string) => ["finance-tracker", userId] as const,
  overview: (userId: string) =>
    [...financeKeys.all(userId), "overview"] as const,
  transactions: (
    userId: string,
    filters: TransactionFilters,
    page: number,
    limit: number,
  ) =>
    [...financeKeys.all(userId), "transactions", filters, page, limit] as const,
  summary: (userId: string, period: SummaryPeriod) =>
    [...financeKeys.all(userId), "summary", period] as const,
  labels: (userId: string, type: string, search: string) =>
    [...financeKeys.all(userId), "labels", type, search] as const,
};

export function overviewOptions(userId: string) {
  return queryOptions({
    queryKey: financeKeys.overview(userId),
    queryFn: ({ signal }) => financeRequest<FinanceOverview>("", { signal }),
    staleTime: 30_000,
  });
}

export function transactionsOptions(
  userId: string,
  filters: TransactionFilters = {},
  page = 1,
  limit = 20,
) {
  return queryOptions({
    queryKey: financeKeys.transactions(userId, filters, page, limit),
    queryFn: ({ signal }) =>
      requestTransactionPage(filters, page, limit, { signal }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

export function summaryOptions(userId: string, period: SummaryPeriod) {
  return queryOptions({
    queryKey: financeKeys.summary(userId, period),
    queryFn: ({ signal }) =>
      financeRequest<FinanceSummary>(`/summary?period=${period}`, { signal }),
    staleTime: 30_000,
  });
}
