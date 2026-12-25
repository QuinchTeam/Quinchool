"use client";
import type * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "@/shared/utils/cn";
export type TextInputProps = Omit<React.ComponentProps<"input">, "type"> & {
  type?:
    | "text"
    | "email"
    | "password"
    | "url"
    | "search"
    | "tel"
    | "number"
    | "date"
    | "month"
    | "time"
    | "datetime-local"
    | "week";
};

// Only InputGroupInput uses the bare input; page forms use Input.
export function InputBase({ className, type, ...props }: TextInputProps) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-14 w-full min-w-0 rounded-lg border border-input bg-card px-4 py-1 text-base transition-[color,box-shadow] outline-none file:inline-flex file:h-10 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/25 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30",
        className,
      )}
      {...props}
    />
  );
}
