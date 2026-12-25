"use client";

import { useQuery } from "@tanstack/react-query";
import { useFinanceScope } from "./use-finance-scope.context";
import { useEffect, useState } from "react";
import type { TransactionType } from "../types/finance";
import {
  labelsOptions,
  transactionsOptions,
  type TransactionPageInput,
} from "./finance.query";

export function useTransactions(input?: TransactionPageInput) {
  return useQuery(transactionsOptions(useFinanceScope(), input));
}

export function useTransactionLabels(type: TransactionType, search: string) {
  const scope = useFinanceScope();
  const [debounced, setDebounced] = useState(search);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(timer);
  }, [search]);
  return useQuery(labelsOptions(scope, type, debounced));
}
