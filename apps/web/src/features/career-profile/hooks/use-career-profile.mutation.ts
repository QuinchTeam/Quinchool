"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { careerProfileOptions } from "./career-profile.query";
import { fetchCareerProfile } from "../api/career-profile.api";
import type { CareerProfileValues } from "@/features/career-profile/schemas/career-profile";

export function useSaveCareerProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (values: CareerProfileValues) =>
      fetchCareerProfile({
        method: "PUT",
        body: JSON.stringify(values),
      }),
    onSuccess: async (profile) => {
      const { queryKey } = careerProfileOptions;
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData(queryKey, profile);
    },
  });
}
