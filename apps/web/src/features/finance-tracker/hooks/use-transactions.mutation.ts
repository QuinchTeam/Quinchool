"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useFinanceScope } from "./use-finance-scope.context";

import { financeRequest } from "../api/finance.api";
import { financeKey } from "./finance.query";
import type { TransactionInput, TransferInput } from "../types/finance";

export function useSaveTransaction() {
  const scope = useFinanceScope();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id?: string; values: TransactionInput }) =>
      financeRequest<{ id: string }>(
        id ? `/transactions/${id}` : "/transactions",
        {
          method: id ? "PUT" : "POST",
          body: JSON.stringify(values),
        },
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: financeKey(scope) }),
  });
}

export function useDeleteTransaction() {
  const scope = useFinanceScope();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      financeRequest<void>(`/transactions/${id}`, { method: "DELETE" }),
    onSuccess: () => client.invalidateQueries({ queryKey: financeKey(scope) }),
  });
}

export function useCreateTransfer() {
  const scope = useFinanceScope();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (values: TransferInput) =>
      financeRequest<{ transactionIds: string[] }>("/transfers", {
        method: "POST",
        body: JSON.stringify(values),
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: financeKey(scope) }),
  });
}
