"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/button";
import { CardContent } from "@/shared/components/ui/card";
import { Form } from "@/shared/components/ui/form";
import {
  AuthField,
  AuthLink,
  withEmail,
} from "@/features/auth/components/auth-form-parts";
import { type LoginValues, loginSchema } from "@/features/auth/schemas/auth";
import { useSignIn } from "../hooks/use-auth.mutation";

export function LoginForm({ children }: { children: ReactNode }) {
  const router = useRouter();
  const initialEmail = useSearchParams().get("email") ?? "";
  const mutation = useSignIn();
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: initialEmail, password: "" },
  });
  const email = useWatch({ control: form.control, name: "email" });

  function onSubmit(values: LoginValues) {
    mutation.mutate(values, {
      onError: (error) => toast.error(error.message),
      onSuccess: () => {
        toast.success("Signed in");
        router.push("/");
      },
    });
  }

  return (
    <Form {...form}>
      <CardContent>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-4"
        >
          <AuthField
            control={form.control}
            name="email"
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
          />
          <AuthField
            control={form.control}
            name="password"
            label="Password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            action={
              <AuthLink href={withEmail("/auth/forget-password", email)}>
                Forgot password?
              </AuthLink>
            }
          />
          <Button
            type="submit"
            className="w-full"
            loading={mutation.isPending}
            loadingText="Signing in..."
          >
            Sign in
          </Button>
        </form>
      </CardContent>
      {children}
    </Form>
  );
}
