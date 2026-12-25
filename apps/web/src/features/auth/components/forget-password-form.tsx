"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/button";
import { CardContent } from "@/shared/components/ui/card";
import { Form } from "@/shared/components/ui/form";
import { AuthField } from "@/features/auth/components/auth-form-parts";
import {
  type ForgetPasswordValues,
  forgetPasswordSchema,
} from "@/features/auth/schemas/auth";
import { useRequestPasswordReset } from "../hooks/use-auth.mutation";

export function ForgetPasswordForm({ children }: { children: ReactNode }) {
  const initialEmail = useSearchParams().get("email") ?? "";
  const mutation = useRequestPasswordReset();
  const form = useForm<ForgetPasswordValues>({
    resolver: zodResolver(forgetPasswordSchema),
    defaultValues: { email: initialEmail },
  });

  function onSubmit(values: ForgetPasswordValues) {
    mutation.mutate(values, {
      onError: (error) => toast.error(error.message),
      onSuccess: () => {
        toast.success("If that email exists, a reset link has been sent");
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
          <Button
            type="submit"
            className="w-full"
            loading={mutation.isPending}
            loadingText="Sending..."
          >
            Send reset link
          </Button>
        </form>
      </CardContent>
      {children}
    </Form>
  );
}
