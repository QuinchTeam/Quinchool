import type { Metadata } from "next";
import { Suspense } from "react";

import {
  AuthContainer,
  AuthHeader,
  AuthEmailFooter,
  RegisterForm,
} from "@/features/auth";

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
