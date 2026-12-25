"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { FormEvent } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useCareerProfile } from "@/features/career-profile/hooks/use-career-profile.query";
import { useSaveCareerProfile } from "@/features/career-profile/hooks/use-career-profile.mutation";
import { emptyCareerProfile } from "@/features/career-profile/schemas/defaults";
import {
  validationFieldNames,
  validationMessages,
} from "@/features/career-profile/utils/validation-errors";
import {
  type CareerProfileValues,
  careerProfileSchema,
} from "@/features/career-profile/schemas/career-profile";
import { observeOperation } from "@/shared/observability/operation";

export function useCareerProfileForm() {
  const { data: careerProfile, error, isLoading, refetch } = useCareerProfile();
  const saveCareerProfile = useSaveCareerProfile();
  const form = useForm<CareerProfileValues>({
    resolver: zodResolver(careerProfileSchema),
    defaultValues: emptyCareerProfile(),
    values: careerProfile ?? undefined,
  });

  async function save(values: CareerProfileValues) {
    try {
      await saveCareerProfile.mutateAsync(values);
      toast.success("Career profile saved");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not save career profile",
      );
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    void observeOperation("career-profile.save", async (span) =>
      form.handleSubmit(save, (errors) => {
        span.setAttribute(
          "validation.error_count",
          validationFieldNames(errors).length,
        );
        toast.error("Review the required fields", {
          description: validationMessages(errors)[0],
        });
      })(event),
    );
  }

  return {
    form,
    error,
    isLoading,
    isPending: saveCareerProfile.isPending,
    onSubmit,
    refetch,
  };
}
