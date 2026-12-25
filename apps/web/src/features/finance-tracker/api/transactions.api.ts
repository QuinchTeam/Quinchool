import { financeEnvelopeRequest } from "./finance.api";
import type {
  HistoryPeriod,
  Transaction,
  TransactionFilters,
  TransactionPage,
} from "../types/finance";
// Period filters use browser-local [from, to) instants, not Manila bucket labels.
function periodRange(period: HistoryPeriod, now = new Date()) {
  const day = (offset = 0) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const month = (offset = 0) =>
    new Date(now.getFullYear(), now.getMonth() + offset, 1);
  switch (period) {
    case "today":
      return { from: day(), to: day(1) };
    case "last7":
      return { from: day(-6), to: day(1) };
    case "thisMonth":
      return { from: month(), to: month(1) };
    case "lastMonth":
      return { from: month(-1), to: month() };
    case "thisYear":
      return {
        from: new Date(now.getFullYear(), 0, 1),
        to: new Date(now.getFullYear() + 1, 0, 1),
      };
  }
}

function transactionsPath(
  filters: TransactionFilters,
  page: number,
  limit: number,
) {
  const params = new URLSearchParams({
    limit: String(limit),
    page: String(page),
  });
  if (filters.walletId) params.set("walletId", filters.walletId);
  if (filters.type) params.set("type", filters.type);
  if (filters.search) params.set("search", filters.search);
  if (filters.sort) params.set("sort", filters.sort);
  if (filters.excludeTransfers) params.set("excludeTransfers", "true");
  if (filters.period) {
    const { from, to } = periodRange(filters.period);
    params.set("from", from.toISOString());
    params.set("to", to.toISOString());
  }
  return `/transactions?${params}`;
}

export async function requestTransactionPage(
  filters: TransactionFilters,
  page: number,
  limit: number,
  init: RequestInit,
): Promise<TransactionPage> {
  const { data, meta } = await financeEnvelopeRequest<
    Transaction[],
    Omit<TransactionPage, "items">
  >(transactionsPath(filters, page, limit), init);
  return {
    items: data,
    page: meta?.page ?? page,
    pageSize: meta?.pageSize ?? limit,
    total: meta?.total ?? data.length,
    pageCount: meta?.pageCount ?? 1,
  };
}
