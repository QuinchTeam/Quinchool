import type { Metadata } from "next";
import { Suspense } from "react";

import {
  AuthContainer,
  AuthHeader,
} from "@/features/auth/components/auth-container";
import { AuthEmailFooter } from "@/features/auth/components/auth-form-parts";
import { ForgetPasswordForm } from "@/features/auth/components/forget-password-form";

export const metadata: Metadata = { title: "Forgot Password - Quinchool" };

export default function Page() {
  return (
    <AuthContainer>
      <AuthHeader
        title="Forgot password"
        scene="forget"
        description="Enter your email and we'll send you a reset link."
      />
      <Suspense>
        <ForgetPasswordForm>
          <AuthEmailFooter
            text="Remembered it?"
            href="/auth/login"
            linkLabel="Sign in"
          />
        </ForgetPasswordForm>
      </Suspense>
    </AuthContainer>
  );
}
