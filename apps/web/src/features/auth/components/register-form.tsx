"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/button";
import { CardContent } from "@/shared/components/ui/card";
import { Form } from "@/shared/components/ui/form";
import { AuthField } from "@/features/auth/components/auth-form-parts";
import {
  type RegisterValues,
  registerSchema,
} from "@/features/auth/schemas/auth";
import { signUp } from "@/shared/clients/auth";

export function RegisterForm({ children }: { children: ReactNode }) {
  const router = useRouter();
  const initialEmail = useSearchParams().get("email") ?? "";
  const form = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", email: initialEmail, password: "" },
  });

  async function onSubmit(values: RegisterValues) {
    const { error } = await signUp.email(values);
    if (error) {
      toast.error(error.message ?? "Could not create account");
      return;
    }
    toast.success("Account created");
    router.push("/");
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
            name="name"
            label="Name"
            autoComplete="name"
            placeholder="Your name"
          />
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
            autoComplete="new-password"
            placeholder="At least 8 characters"
          />
          <Button
            type="submit"
            className="w-full"
            loading={form.formState.isSubmitting}
            loadingText="Creating account..."
          >
            Create account
          </Button>
        </form>
      </CardContent>
      {children}
    </Form>
  );
}
