"use client";

import { useFormContext } from "react-hook-form";

import {
  CheckboxGroup,
  CheckboxGroupItem,
} from "@/shared/components/ui/checkbox-group";
import { FormField, FormItem, FormMessage } from "@/shared/components/ui/form";
import type { JobScraperConfig } from "@/features/jobs-scraper/schemas/job-scraper-config";

export function CheckboxGroupField({
  label,
  name,
  options,
}: {
  label?: string;
  name: "philippinesWorkModes";
  options: readonly string[];
}) {
  const { control } = useFormContext<JobScraperConfig>();

  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <fieldset>
            {label ? (
              <legend className="mb-3 text-sm font-medium">{label}</legend>
            ) : null}
            <CheckboxGroup
              value={field.value}
              onValueChange={(value) => field.onChange(value)}
            >
              {options.map((option) => (
                <CheckboxGroupItem key={option} value={option}>
                  {option}
                </CheckboxGroupItem>
              ))}
            </CheckboxGroup>
          </fieldset>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
