"use client";

import { Button } from "@/shared/components/ui/button";
import { useUpdateJobClassification } from "@/features/jobs-scraper/hooks/use-jobs-scraper.mutation";
import {
  JOB_CLASSIFICATION_LABELS,
  JOB_CLASSIFICATIONS,
} from "@/features/jobs-scraper/constants/jobs";
import type { SavedJob } from "@/features/jobs-scraper/types/jobs";

export function MoveJobActions({ job }: { job: SavedJob }) {
  const updateClassification = useUpdateJobClassification();

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Move to</span>
        {JOB_CLASSIFICATIONS.filter(
          (option) => option !== job.classification,
        ).map((option) => (
          <Button
            key={option}
            size="sm"
            variant="outline"
            disabled={updateClassification.isPending}
            loading={
              updateClassification.isPending &&
              updateClassification.variables?.classification === option
            }
            loadingText="Moving..."
            onClick={() =>
              updateClassification.mutate({
                classification: option,
                id: job.id,
              })
            }
          >
            {JOB_CLASSIFICATION_LABELS[option]}
          </Button>
        ))}
      </div>
      {updateClassification.isError ? (
        <p className="text-sm text-destructive">
          The job could not be moved. Try again.
        </p>
      ) : null}
    </div>
  );
}
