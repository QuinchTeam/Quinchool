"use client";

import { useMutation } from "@tanstack/react-query";
import { uploadAvatar } from "../api/avatar.api";

export function useUploadAvatar(onSuccess: () => void) {
  return useMutation({ mutationFn: uploadAvatar, onSuccess });
}
