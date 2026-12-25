"use client";

import { useMutation } from "@tanstack/react-query";
import {
  signIn,
  signUp,
  resetPassword,
  requestPasswordReset,
} from "@/shared/clients/auth";
import type {
  LoginValues,
  RegisterValues,
  ForgetPasswordValues,
} from "../schemas/auth";

export function useSignIn() {
  return useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (values: LoginValues) => {
      const { error } = await signIn.email(values);
      if (error) throw new Error(error.message ?? "Could not sign in");
    },
  });
}

export function useSignUp() {
  return useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (values: RegisterValues) => {
      const { error } = await signUp.email(values);
      if (error) throw new Error(error.message ?? "Could not create account");
    },
  });
}

export function useRequestPasswordReset() {
  return useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (values: ForgetPasswordValues) => {
      const { error } = await requestPasswordReset({
        email: values.email,
        redirectTo: "/auth/update-password",
      });
      if (error) throw new Error(error.message ?? "Could not send reset link");
    },
  });
}

export function useResetPassword() {
  return useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (values: { newPassword: string; token: string }) => {
      const { error } = await resetPassword(values);
      if (error) throw new Error(error.message ?? "Could not update password");
    },
  });
}
