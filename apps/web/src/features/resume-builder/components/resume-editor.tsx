"use client";

import { toast } from "sonner";
import { useEffect, useMemo, useState } from "react";

import {
  CareerProfileFallback,
  useCareerProfile,
  type CareerProfileValues,
} from "@/features/career-profile";
import { ResumeContentToolbar } from "@/features/resume-builder/components/resume-content-toolbar";
import { ResumePdfPreview } from "@/features/resume-builder/components/resume-pdf-preview";
import { type ResumeLayout } from "@/features/resume-builder/api/resume-layout.api";
import { useResumeLayout } from "@/features/resume-builder/hooks/use-resume-layout.query";
import { useSaveResumeLayout } from "@/features/resume-builder/hooks/use-resume-layout.mutation";
import { filterResumeContent } from "@/features/resume-builder/tailoring/resume";

export function ResumeEditor() {
  const { data: careerProfile, error, isLoading, refetch } = useCareerProfile();
  const resumeLayout = useResumeLayout();
  const { mutate: save } = useSaveResumeLayout((error) =>
    toast.error(error.message),
  );

  if (error || (!isLoading && !careerProfile)) {
    return <CareerProfileFallback error={error} retry={() => void refetch()} />;
  }

  if (resumeLayout.isLoadingError) {
    return (
      <CareerProfileFallback
        error={resumeLayout.error}
        retry={() => void resumeLayout.refetch()}
      />
    );
  }

  return careerProfile && resumeLayout.data ? (
    <ResumeBuilder
      layout={resumeLayout.data}
      profile={careerProfile}
      save={save}
    />
  ) : (
    <ResumePdfPreview isLoading profile={null} />
  );
}

function ResumeBuilder({
  layout,
  profile,
  save,
}: {
  layout: ResumeLayout;
  profile: CareerProfileValues;
  save: (layout: ResumeLayout) => void;
}) {
  // Use the saved layout until the first edit, then preserve the draft across refetches.
  const [draft, setDraft] = useState<ResumeLayout>();
  const current = draft ?? layout;
  const excluded = useMemo(() => new Set(current.excluded), [current.excluded]);
  const resumeProfile = useMemo(
    () => filterResumeContent(profile, excluded, current.order),
    [profile, excluded, current.order],
  );

  // Autosave only user edits so loading or refreshing a saved layout never writes it back.
  useEffect(() => {
    if (!draft) return;
    const timer = setTimeout(() => save(draft), 600);
    return () => clearTimeout(timer);
  }, [draft, save]);

  return (
    <>
      <ResumeContentToolbar
        profile={profile}
        excluded={excluded}
        order={current.order}
        onChange={setDraft}
      />
      <ResumePdfPreview profile={resumeProfile} />
    </>
  );
}
