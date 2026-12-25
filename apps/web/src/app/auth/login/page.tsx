import type { Metadata } from "next";
import { Suspense } from "react";

import {
  AuthContainer,
  AuthHeader,
} from "@/features/auth/components/auth-container";
import { AuthEmailFooter } from "@/features/auth/components/auth-form-parts";
import { LoginForm } from "@/features/auth/components/login-form";

export const metadata: Metadata = { title: "Login - Quinchool" };

export default function Page() {
  return (
    <AuthContainer>
      <AuthHeader
        title="Sign in"
        scene="login"
        description="Enter your email and password to continue."
      />
      <Suspense>
        <LoginForm>
          <AuthEmailFooter
            text="Don't have an account?"
            href="/auth/register"
            linkLabel="Sign up"
          />
        </LoginForm>
      </Suspense>
    </AuthContainer>
  );
}
