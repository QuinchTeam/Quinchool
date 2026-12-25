"use client";

import { Button } from "@/shared/components/ui/button";
import { useReviewCounts } from "@/features/jobs-scraper/hooks/use-jobs-scraper.query";
import {
  REVIEW_FILTERS,
  useReviewFilter,
} from "@/features/jobs-scraper/hooks/use-review-filter.param";
import { JOB_CLASSIFICATION_LABELS } from "@/features/jobs-scraper/constants/jobs";

export function ReviewFilters() {
  const { data: counts } = useReviewCounts();
  const [filter, setFilter] = useReviewFilter();

  return (
    <div className="flex flex-wrap gap-2">
      {REVIEW_FILTERS.map((item) => (
        <Button
          key={item}
          size="sm"
          variant={filter === item ? "default" : "outline"}
          onClick={() => setFilter(item)}
        >
          {item === "ALL" ? "All" : JOB_CLASSIFICATION_LABELS[item]}
          <span className="text-xs opacity-70">
            {item === "ALL"
              ? (counts?.savedJobCount ?? 0)
              : (counts?.classificationCounts[item] ?? 0)}
          </span>
        </Button>
      ))}
    </div>
  );
}
