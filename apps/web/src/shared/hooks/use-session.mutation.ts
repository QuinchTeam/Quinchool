"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { signOut } from "../clients/auth";

export function useSignOut() {
  const client = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: async () => {
      const { error } = await signOut();
      if (error) throw new Error(error.message ?? "Sign out failed.");
    },
    onSuccess: () => {
      client.clear();
      router.replace("/auth/login");
    },
  });
}
