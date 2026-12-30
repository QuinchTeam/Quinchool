"use client";

import { CodeIcon } from "@phosphor-icons/react/dist/ssr/Code";
import { useFormContext } from "react-hook-form";
import {
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/components/ui/form";
import { StringListInput } from "@/shared/components/forms/string-list-input";
import { SectionCard } from "../shared/section-card";
import type { JobScraperConfig } from "../../schemas/job-scraper-config";

export function TechnologiesSection() {
  const { control } = useFormContext<JobScraperConfig>();
  return (
    <SectionCard
      icon={CodeIcon}
      title="Technologies"
      description="Your match is the share of each job’s technologies on this list. Add more from any job’s details."
    >
      <FormField
        control={control}
        name="requiredTechnologies"
        render={({ field, fieldState }) => (
          <FormItem>
            <FormLabel>Preferred</FormLabel>
            <StringListInput
              ariaLabel="Preferred technologies"
              placeholder="React, TypeScript — press Enter to add"
              invalid={Boolean(fieldState.error)}
              value={field.value}
              onChange={field.onChange}
            />
            <FormMessage />
          </FormItem>
        )}
      />
    </SectionCard>
  );
}
