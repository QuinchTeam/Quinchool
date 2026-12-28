"use client";

import { CalendarBlankIcon } from "@phosphor-icons/react/dist/ssr/CalendarBlank";
import { SortDescendingIcon } from "@phosphor-icons/react/dist/ssr/SortDescending";
import { AppIcon } from "@/shared/components/ui/icon";
import { Toggle } from "@/shared/components/ui/toggle";
import { JOB_SOURCES } from "../constants/jobs";
import type { ListFilters } from "../matching/criteria";
import { toggleSource } from "../matching/job-list.pure";
import type { SavedJob } from "../types/jobs";

export function JobFilterBar({
  filters,
  setFilters,
  jobs,
}: ListFilters & { jobs: SavedJob[] }) {
  const {
    visibleSources = [],
    highestMatch = false,
    latestFirst = false,
  } = filters;

  return (
    <div className="@container flex flex-wrap items-center justify-between gap-3">
      <div
        role="group"
        aria-label="Job sources"
        className="grid w-full grid-cols-2 gap-2 @max-xs:*:text-xs @lg:flex @lg:w-auto @lg:flex-wrap"
      >
        <Toggle
          size="sm"
          variant="outline"
          pressed={!visibleSources.length}
          onPressedChange={() => setFilters({ ...filters, visibleSources: [] })}
        >
          All sources
          <span className="text-xs tabular-nums opacity-70 @max-2xs:hidden">
            {jobs.length}
          </span>
        </Toggle>
        {JOB_SOURCES.map((source) => (
          <Toggle
            key={source}
            size="sm"
            variant="outline"
            pressed={visibleSources.includes(source)}
            onPressedChange={() =>
              setFilters({
                ...filters,
                visibleSources: toggleSource(visibleSources, source),
              })
            }
          >
            {source}
            <span className="text-xs tabular-nums opacity-70 @max-2xs:hidden">
              {jobs.filter((job) => job.source === source).length}
            </span>
          </Toggle>
        ))}
      </div>
      <div
        role="group"
        aria-label="Sort jobs"
        className="grid w-full grid-cols-2 gap-2 @max-xs:*:text-xs @lg:flex @lg:w-auto @lg:items-center"
      >
        <span className="mr-1 hidden text-xs text-muted-foreground @lg:inline">
          Sort by
        </span>
        <Toggle
          size="sm"
          variant="outline"
          pressed={highestMatch}
          onPressedChange={(pressed) =>
            setFilters({ ...filters, highestMatch: pressed })
          }
        >
          <AppIcon icon={SortDescendingIcon} className="@max-2xs:hidden" />
          Highest match
        </Toggle>
        <Toggle
          size="sm"
          variant="outline"
          pressed={latestFirst}
          onPressedChange={(pressed) =>
            setFilters({ ...filters, latestFirst: pressed })
          }
        >
          <AppIcon icon={CalendarBlankIcon} className="@max-2xs:hidden" />
          {highestMatch ? "Then latest" : "Latest first"}
        </Toggle>
      </div>
    </div>
  );
}
