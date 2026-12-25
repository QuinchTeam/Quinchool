"use client";

import { useQuery } from "@tanstack/react-query";
import { runnersOptions } from "./runners.query";

export function useRunners() {
  return useQuery(runnersOptions);
}
