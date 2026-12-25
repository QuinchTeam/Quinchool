"use client";

import { useEffect, useMemo, useState } from "react";

import {
  CareerProfileFallback,
  useCareerProfile,
  type CareerProfileValues,
} from "@/features/career-profile";
import { ResumeContentToolbar } from "@/features/resume-builder/components/resume-content-toolbar";
import { ResumePdfPreview } from "@/features/resume-builder/components/resume-pdf-preview";
import {
  type ResumeLayout,
  useResumeLayout,
} from "@/features/resume-builder/hooks/use-resume-layout";
import { filterResumeContent } from "@/features/resume-builder/tailoring/resume";
import { useResumeBuilderStore } from "@/features/resume-builder/store/resume-builder-store";

export function ResumeEditor() {
  const { careerProfile, error, isLoading, refetch } = useCareerProfile();
  const resumeLayout = useResumeLayout();

  if (error || (!isLoading && !careerProfile)) {
    return <CareerProfileFallback error={error} retry={() => void refetch()} />;
  }

  return careerProfile && resumeLayout.layout ? (
    <ResumeBuilder
      layout={resumeLayout.layout}
      profile={careerProfile}
      save={resumeLayout.save}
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
  // Load the saved layout before the toolbar first reads the store.
  useState(() => useResumeBuilderStore.getState().load(layout));
  const excluded = useResumeBuilderStore((state) => state.excluded);
  const order = useResumeBuilderStore((state) => state.order);
  const resumeProfile = useMemo(
    () => filterResumeContent(profile, excluded, order),
    [profile, excluded, order],
  );

  // Autosave only user edits; the initial load happens before this subscribes.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const unsubscribe = useResumeBuilderStore.subscribe((state, previous) => {
      if (
        state.excluded === previous.excluded &&
        state.order === previous.order
      )
        return;
      clearTimeout(timer);
      timer = setTimeout(
        () => save({ excluded: [...state.excluded], order: state.order }),
        600,
      );
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [save]);

  return (
    <>
      <ResumeContentToolbar profile={profile} />
      <ResumePdfPreview profile={resumeProfile} />
    </>
  );
}
