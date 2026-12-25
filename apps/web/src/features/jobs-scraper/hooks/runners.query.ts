import { queryOptions } from "@tanstack/react-query";
import { runners, type Device } from "../api/runners.api";

export const runnersOptions = queryOptions({
  queryKey: ["jobs-scraper", "runners"],
  queryFn: ({ signal }) => runners<Device[]>("", { signal }),
  refetchInterval: 10_000,
});
