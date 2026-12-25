"use client";

import { MagicWandIcon } from "@phosphor-icons/react/dist/ssr/MagicWand";
import { useMemo } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  buildResumeSchema,
  type BuildResumeValues,
} from "../schemas/build-resume";
import {
  Form,
  FormField,
  FormItem,
  FormMessage,
  FormLabel,
  FormControl,
} from "@/shared/components/ui/form";

import {
  CareerProfileFallback,
  useCareerProfile,
} from "@/features/career-profile";
import { ResumePdfPreview } from "@/features/resume-builder/components/resume-pdf-preview";
import {
  TextModelSelector,
  DEFAULT_TEXT_GENERATION_MODEL_ID,
} from "@/features/text-generation";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";
import { AppIcon } from "@/shared/components/ui/icon";

import { Textarea } from "@/shared/components/ui/textarea";
import { useTailorResume } from "@/features/resume-builder/hooks/use-resume.mutation";
import { applyTailoredResume } from "@/features/resume-builder/tailoring/resume";

export function ResumeTailor() {
  const form = useForm<BuildResumeValues>({
    resolver: zodResolver(buildResumeSchema),
    defaultValues: {
      jobRequirement: "",
      modelId: DEFAULT_TEXT_GENERATION_MODEL_ID,
    },
  });
  const jobRequirement = useWatch({
    control: form.control,
    name: "jobRequirement",
  });
  const { data: careerProfile, error, isLoading, refetch } = useCareerProfile();
  const buildResume = useTailorResume(careerProfile);
  // Before tailoring, show identity and education but leave bullets and skills empty.
  const resumeProfile = useMemo(
    () =>
      careerProfile
        ? applyTailoredResume(careerProfile, buildResume.data)
        : null,
    [buildResume.data, careerProfile],
  );

  if (error || (!isLoading && !careerProfile)) {
    return <CareerProfileFallback error={error} retry={() => void refetch()} />;
  }

  return (
    <>
      <Card variant="minimal" className="w-full shrink-0 gap-4 xl:w-md">
        <Form {...form}>
          <form
            className="grid gap-4"
            onSubmit={form.handleSubmit((values) => buildResume.mutate(values))}
          >
            <h2 className="font-semibold">Tailor to a job</h2>
            <FormField
              control={form.control}
              name="modelId"
              render={({ field }) => (
                <FormItem>
                  <TextModelSelector
                    label="Model"
                    value={field.value}
                    onValueChange={field.onChange}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="jobRequirement"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Job Requirements</FormLabel>
                  <FormControl>
                    <Textarea
                      className="min-h-64"
                      placeholder="Paste the job description here."
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button
              type="submit"
              disabled={!jobRequirement.trim()}
              loading={buildResume.isPending}
              loadingText="Tailoring..."
            >
              <AppIcon icon={MagicWandIcon} />
              Tailor Resume
            </Button>
            {buildResume.isError && (
              <p className="text-sm text-destructive">
                {buildResume.error.message}
              </p>
            )}
          </form>
        </Form>
      </Card>
      <ResumePdfPreview
        isLoading={isLoading || buildResume.isPending}
        profile={resumeProfile}
      />
    </>
  );
}
