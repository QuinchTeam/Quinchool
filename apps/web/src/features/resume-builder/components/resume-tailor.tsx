"use client";

import { MagicWandIcon } from "@phosphor-icons/react/dist/ssr/MagicWand";
import { useMemo, useState } from "react";

import {
  CareerProfileFallback,
  useCareerProfile,
} from "@/features/career-profile";
import { ResumePdfPreview } from "@/features/resume-builder/components/resume-pdf-preview";
import {
  TextModelSelector,
  DEFAULT_TEXT_GENERATION_MODEL_ID,
  type TextGenerationModelId,
} from "@/features/text-generation";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";
import { AppIcon } from "@/shared/components/ui/icon";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import { useResumeBuilder } from "@/features/resume-builder/hooks/use-resume-builder";
import { applyTailoredResume } from "@/features/resume-builder/tailoring/resume";

export function ResumeTailor() {
  const [jobRequirement, setJobRequirement] = useState("");
  const [modelId, setModelId] = useState<TextGenerationModelId>(
    DEFAULT_TEXT_GENERATION_MODEL_ID,
  );
  const { careerProfile, error, isLoading, refetch } = useCareerProfile();
  const { buildResume } = useResumeBuilder(careerProfile);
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
        <h2 className="font-semibold">Tailor to a job</h2>
        <TextModelSelector
          label="Model"
          value={modelId}
          onValueChange={setModelId}
        />
        <div className="grid gap-2">
          <Label htmlFor="job-requirements">Job Requirements</Label>
          <Textarea
            id="job-requirements"
            className="min-h-64"
            placeholder="Paste the job description here."
            value={jobRequirement}
            onChange={(event) => setJobRequirement(event.target.value)}
          />
        </div>
        <Button
          type="button"
          disabled={!jobRequirement.trim()}
          loading={buildResume.isPending}
          loadingText="Tailoring..."
          onClick={() =>
            buildResume.mutate({
              jobRequirement: jobRequirement.trim(),
              modelId,
            })
          }
        >
          <AppIcon icon={MagicWandIcon} />
          Tailor Resume
        </Button>
        {buildResume.isError && (
          <p className="text-sm text-destructive">
            {buildResume.error.message}
          </p>
        )}
      </Card>
      <ResumePdfPreview
        isLoading={isLoading || buildResume.isPending}
        profile={resumeProfile}
      />
    </>
  );
}
