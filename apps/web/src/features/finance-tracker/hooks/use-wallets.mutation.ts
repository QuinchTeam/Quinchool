"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useFinanceScope } from "./use-finance-scope.context";

import { financeRequest } from "../api/finance.api";
import { financeKey, overviewOptions } from "./finance.query";
import type { WalletInput } from "../types/finance";

export function useSaveWallet() {
  const scope = useFinanceScope();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id?: string; values: WalletInput }) =>
      financeRequest<{ id: string }>(id ? `/wallets/${id}` : "/wallets", {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(values),
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: financeKey(scope) }),
  });
}

export function useDeleteWallet() {
  const scope = useFinanceScope();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      financeRequest<void>(`/wallets/${id}`, { method: "DELETE" }),
    onSuccess: () => client.invalidateQueries({ queryKey: financeKey(scope) }),
  });
}

export function useReorderWallets() {
  const scope = useFinanceScope();
  const client = useQueryClient();
  const { queryKey } = overviewOptions(scope);
  return useMutation({
    mutationFn: (ids: string[]) =>
      financeRequest<void>("/wallets/order", {
        method: "PUT",
        body: JSON.stringify({ ids }),
      }),
    onMutate: async (ids) => {
      await client.cancelQueries({ queryKey });
      const previous = client.getQueryData(queryKey);
      if (previous) {
        const order = new Map(ids.map((id, index) => [id, index]));
        client.setQueryData(queryKey, {
          ...previous,
          wallets: [...previous.wallets].sort(
            (a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
          ),
        });
      }
      return { previous };
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) client.setQueryData(queryKey, context.previous);
    },
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
}
