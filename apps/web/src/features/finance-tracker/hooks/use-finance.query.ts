"use client";

import { useQuery } from "@tanstack/react-query";
import { useFinanceScope } from "./use-finance-scope.context";
import { overviewOptions, summaryOptions } from "./finance.query";
import type { SummaryPeriod } from "../types/finance";

export function useFinanceOverview() {
  return useQuery(overviewOptions(useFinanceScope()));
}

export function useFinanceSummary(period: SummaryPeriod) {
  return useQuery(summaryOptions(useFinanceScope(), period));
}
