"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/button";
import { CardContent } from "@/shared/components/ui/card";
import { Form } from "@/shared/components/ui/form";
import { AuthField } from "@/features/auth/components/auth-form-parts";
import {
  type UpdatePasswordValues,
  updatePasswordSchema,
} from "@/features/auth/schemas/auth";
import { useResetPassword } from "../hooks/use-auth.mutation";

export function UpdatePasswordForm() {
  const router = useRouter();
  const token = useSearchParams().get("token");
  const mutation = useResetPassword();
  const form = useForm<UpdatePasswordValues>({
    resolver: zodResolver(updatePasswordSchema),
    defaultValues: { password: "" },
  });

  function onSubmit(values: UpdatePasswordValues) {
    if (!token) {
      toast.error("Missing or invalid reset token");
      return;
    }
    mutation.mutate(
      { newPassword: values.password, token },
      {
        onError: (error) => toast.error(error.message),
        onSuccess: () => {
          toast.success("Password updated");
          router.push("/auth/login");
        },
      },
    );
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
            name="password"
            label="New password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
          />
          <Button
            type="submit"
            className="w-full"
            disabled={!token}
            loading={mutation.isPending}
            loadingText="Updating..."
          >
            Update password
          </Button>
        </form>
      </CardContent>
    </Form>
  );
}
