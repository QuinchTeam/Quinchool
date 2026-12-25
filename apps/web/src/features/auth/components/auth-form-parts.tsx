"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  type Control,
  type FieldPath,
  type FieldValues,
  useWatch,
} from "react-hook-form";

import { DitherCanvas } from "@/shared/components/graphics/dither-canvas";
import { Button } from "@/shared/components/ui/button";
import { CardFooter } from "@/shared/components/ui/card";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/components/ui/form";
import { Input } from "@/shared/components/ui/input";
import {
  AUTH_SCENES,
  type AuthScene,
} from "@/features/auth/scenes/auth-scenes";

// Carry the typed email to the next auth page, which reads it back as its default.
export function withEmail(path: string, email: string) {
  const trimmed = email.trim();
  return trimmed ? `${path}?email=${encodeURIComponent(trimmed)}` : path;
}

export function AuthDither({ scene }: { scene: AuthScene }) {
  return (
    <div className="size-20 shrink-0 rounded-lg border-2 border-primary/25 p-1">
      <div className="size-full overflow-hidden rounded-md bg-muted text-primary">
        <DitherCanvas scene={AUTH_SCENES[scene]} className="size-full" />
      </div>
    </div>
  );
}

export function AuthField<T extends FieldValues>({
  control,
  name,
  label,
  type,
  autoComplete,
  placeholder,
  action,
}: {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  type?: "email" | "password";
  autoComplete: string;
  placeholder: string;
  action?: ReactNode;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          {action ? (
            <div className="flex items-center justify-between">
              <FormLabel>{label}</FormLabel>
              {action}
            </div>
          ) : (
            <FormLabel>{label}</FormLabel>
          )}
          <FormControl>
            <Input
              variant={type}
              autoComplete={autoComplete}
              placeholder={placeholder}
              {...field}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

export function AuthLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Button
      variant="link"
      size="sm"
      nativeButton={false}
      render={<Link href={href} />}
    >
      {children}
    </Button>
  );
}

type AuthFooterProps = {
  text: string;
  href: string;
  linkLabel: string;
};

export function AuthFooter({ text, href, linkLabel }: AuthFooterProps) {
  return (
    <CardFooter className="justify-center">
      <div className="flex items-center justify-center gap-1 text-sm text-muted-foreground">
        <span>{text}</span>
        <AuthLink href={href}>{linkLabel}</AuthLink>
      </div>
    </CardFooter>
  );
}

export function AuthEmailFooter({ href, ...props }: AuthFooterProps) {
  const email = useWatch<{ email: string }>({ name: "email" });
  return <AuthFooter {...props} href={withEmail(href, email)} />;
}
