import type { Metadata } from "next";
import { Suspense } from "react";

import {
  AuthContainer,
  AuthHeader,
  AuthFooter,
  UpdatePasswordForm,
} from "@/features/auth";

export const metadata: Metadata = { title: "Update Password - Quinchool" };

export default function Page() {
  return (
    <AuthContainer>
      <AuthHeader
        title="Update password"
        scene="update"
        description="Choose a new password for your account."
      />
      <Suspense>
        <UpdatePasswordForm />
      </Suspense>
      <AuthFooter text="Back to" href="/auth/login" linkLabel="Sign in" />
    </AuthContainer>
  );
}
