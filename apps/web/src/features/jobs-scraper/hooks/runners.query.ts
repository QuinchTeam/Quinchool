import { queryOptions } from "@tanstack/react-query";
import { runners, type Device } from "../api/runners.api";
import { retryScraperRead } from "./jobs-scraper.query";

export const runnersOptions = queryOptions({
  queryKey: ["jobs-scraper", "runners"],
  retry: retryScraperRead,
  queryFn: ({ signal }) =>
    runners<Device[]>("", {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    }),
  refetchInterval: 10_000,
});
