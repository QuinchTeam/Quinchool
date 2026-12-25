import type { Metadata } from "next";
import { Suspense } from "react";

import {
  AuthContainer,
  AuthHeader,
} from "@/features/auth/components/auth-container";
import { AuthEmailFooter } from "@/features/auth/components/auth-form-parts";
import { RegisterForm } from "@/features/auth/components/register-form";

export const metadata: Metadata = { title: "Register - Quinchool" };

export default function Page() {
  return (
    <AuthContainer>
      <AuthHeader
        title="Create an account"
        scene="register"
        description="Sign up with your email and password."
      />
      <Suspense>
        <RegisterForm>
          <AuthEmailFooter
            text="Already have an account?"
            href="/auth/login"
            linkLabel="Sign in"
          />
        </RegisterForm>
      </Suspense>
    </AuthContainer>
  );
}
