import type { Metadata } from "next";
import { Suspense } from "react";

import {
  AuthContainer,
  AuthHeader,
  AuthEmailFooter,
  ForgetPasswordForm,
} from "@/features/auth";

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
