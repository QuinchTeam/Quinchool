"use client";

import { useMutation } from "@tanstack/react-query";
import { updateUser } from "@/shared/clients/auth";
import type { ProfileNameValues } from "@/features/auth";

export function useUpdateProfileName() {
  return useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (values: ProfileNameValues) => {
      const { error } = await updateUser(values);
      if (error) throw new Error(error.message ?? "Could not update your name");
    },
  });
}
