import type { Metadata } from "next";
import { Suspense } from "react";

import {
  AuthContainer,
  AuthHeader,
} from "@/features/auth/components/auth-container";
import { AuthFooter } from "@/features/auth/components/auth-form-parts";
import { UpdatePasswordForm } from "@/features/auth/components/update-password-form";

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
