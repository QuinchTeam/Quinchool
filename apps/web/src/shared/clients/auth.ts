import { createAuthClient } from "better-auth/react";

import { apiUrl } from "@/shared/clients/http";
import { apiFetch } from "@/shared/observability/operation";

export const authClient = createAuthClient({
  baseURL: apiUrl(""),
  fetchOptions: { customFetchImpl: apiFetch },
});

export const {
  signIn,
  signUp,
  signOut,
  useSession,
  requestPasswordReset,
  resetPassword,
  updateUser,
} = authClient;
