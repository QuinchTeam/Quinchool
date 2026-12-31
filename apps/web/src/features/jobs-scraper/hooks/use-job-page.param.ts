"use client";

import { useSearchParams } from "next/navigation";

// Every job is already loaded, so change the URL without fetching the route again.
export function useJobPage() {
  const param = Number(useSearchParams().get("page"));
  const page = Math.max(1, Math.floor(param) || 1);

  function setPage(next: number) {
    if (next === page) return;
    const url = new URL(window.location.href);
    if (next === 1) url.searchParams.delete("page");
    else url.searchParams.set("page", String(next));
    window.history.pushState(null, "", url);
  }

  return [page, setPage] as const;
}
