import assert from "node:assert/strict";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { test } from "vite-plus/test";

import { transactionsOptions } from "@/features/finance-tracker/hooks/finance.query";

test("pagination keeps the previous page only within the same login", () => {
  const client = new QueryClient();
  const first = transactionsOptions("first");
  const page = { items: [], page: 1, pageSize: 20, total: 21, pageCount: 2 };
  client.setQueryData(first.queryKey, page);
  const observer = new QueryObserver(client, first);

  observer.setOptions(transactionsOptions("first", { page: 2 }));
  assert.equal(observer.getCurrentResult().isPlaceholderData, true);
  assert.deepEqual(observer.getCurrentResult().data, page);

  observer.setOptions(transactionsOptions("second"));
  assert.equal(observer.getCurrentResult().data, undefined);
  observer.destroy();
  client.clear();
});
