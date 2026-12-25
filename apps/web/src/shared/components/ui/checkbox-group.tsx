"use client";

import { CheckboxGroup as CheckboxGroupPrimitive } from "@base-ui/react/checkbox-group";
import type { ReactNode } from "react";

import { Checkbox } from "@/shared/components/ui/checkbox";
import { Label } from "@/shared/components/ui/label";
import { cn } from "@/shared/utils/cn";

function CheckboxGroup({ className, ...props }: CheckboxGroupPrimitive.Props) {
  return (
    <CheckboxGroupPrimitive
      data-slot="checkbox-group"
      className={cn("grid w-full gap-3", className)}
      {...props}
    />
  );
}

function CheckboxGroupItem({
  children,
  value,
}: {
  children: ReactNode;
  value: string;
}) {
  return (
    <Label data-slot="checkbox-group-item" className="min-w-0 break-words">
      <Checkbox value={value} />
      {children}
    </Label>
  );
}

export { CheckboxGroup, CheckboxGroupItem };
