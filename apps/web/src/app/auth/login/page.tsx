import type { Metadata } from "next";
import { Suspense } from "react";

import {
  AuthContainer,
  AuthHeader,
  AuthEmailFooter,
  LoginForm,
} from "@/features/auth";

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
