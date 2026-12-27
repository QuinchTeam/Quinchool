"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/ssr/ArrowSquareOut";
import { FileTextIcon } from "@phosphor-icons/react/dist/ssr/FileText";
import { InfoIcon } from "@phosphor-icons/react/dist/ssr/Info";
import { MapPinIcon } from "@phosphor-icons/react/dist/ssr/MapPin";
import type { ReactNode } from "react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";
import { AppIcon } from "@/shared/components/ui/icon";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/shared/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { getJobMatch } from "../../matching/job-match.pure";
import type { JobScraperConfig } from "../../schemas/job-scraper-config";
import type { SavedJob } from "../../types/jobs";
import { formatDate } from "../../utils/dates";
import { JobDetails } from "./job-details";
import { SourceLogo } from "./source-logo";

function displayDate(job: SavedJob) {
  const posted = job.postedAt ?? job.postedDate;
  if (posted) return { label: "Posted", value: posted };
  if (job.listingUpdatedDate)
    return { label: "Updated", value: job.listingUpdatedDate };
  if (job.listingCreatedDate)
    return { label: "Created", value: job.listingCreatedDate };
  return { label: "First seen", value: job.firstSeenAt };
}

export interface JobCardProps {
  config: JobScraperConfig;
  footer?: ReactNode;
  isGeneratingResume: boolean;
  job: SavedJob;
  onGenerateResume: () => void;
  resumeDisabled: boolean;
}

export function JobCard(props: JobCardProps) {
  const { config, job, isGeneratingResume, onGenerateResume, resumeDisabled } =
    props;
  const { percent } = getJobMatch(job, config);
  const date = displayDate(job);
  const location =
    job.location !== "Unknown"
      ? job.location
      : job.country !== "Unknown"
        ? job.country
        : "Location unknown";

  return (
    <Card variant="minimal" className="@container px-3 py-2 sm:px-4">
      <div className="grid min-w-0 grid-cols-2 items-center gap-x-2 gap-y-1.5 @4xl:flex @4xl:gap-4">
        <div className="col-span-2 flex flex-wrap items-center gap-4 @lg:col-span-1 @4xl:contents">
          <div className="w-44 shrink-0">
            <SourceLogo source={job.source} />
          </div>
          <Badge variant="secondary" className="w-32 tabular-nums">
            {percent}% match
          </Badge>
        </div>
        <h3
          className="col-span-2 min-w-0 text-sm font-semibold wrap-anywhere @4xl:line-clamp-2 @4xl:flex-1"
          title={job.title}
        >
          {job.title}
        </h3>
        <div className="flex min-w-0 flex-col gap-0.5 text-xs text-muted-foreground @lg:col-span-2 @lg:flex-row @lg:gap-4 @4xl:contents">
          <span
            className="flex min-w-0 items-center gap-1 @4xl:w-1/6 @4xl:shrink-0"
            title={location}
          >
            <AppIcon icon={MapPinIcon} className="size-4 shrink-0" />
            <span className="truncate">{location}</span>
          </span>
          <span className="shrink-0 tabular-nums @lg:ml-auto @lg:w-52 @lg:whitespace-nowrap">
            {date.label}{" "}
            <time dateTime={date.value}>{formatDate(date.value)}</time>
          </span>
        </div>
        <div className="flex shrink-0 items-center justify-self-end @lg:col-start-2 @lg:row-start-1">
          <Sheet>
            <Tooltip>
              <TooltipTrigger
                render={
                  <SheetTrigger
                    render={
                      <Button type="button" size="icon-xs" variant="ghost" />
                    }
                  />
                }
                aria-label={"Job details for " + job.title}
              >
                <AppIcon icon={InfoIcon} />
              </TooltipTrigger>
              <TooltipContent>Job details</TooltipContent>
            </Tooltip>
            <SheetContent
              side="left"
              className="data-[side=left]:w-full data-[side=left]:sm:max-w-xl"
            >
              <JobDetails {...props} location={location} />
            </SheetContent>
          </Sheet>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="ghost"
                  nativeButton={false}
                  render={
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  }
                />
              }
              aria-label={"Open " + job.title + " on " + job.source}
            >
              <AppIcon icon={ArrowSquareOutIcon} />
            </TooltipTrigger>
            <TooltipContent>Open on {job.source}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  disabled={resumeDisabled}
                  loading={isGeneratingResume}
                  onClick={onGenerateResume}
                />
              }
              aria-label={"Generate resume for " + job.title}
            >
              <AppIcon icon={FileTextIcon} className="text-primary" />
            </TooltipTrigger>
            <TooltipContent>
              {isGeneratingResume ? "Generating resume…" : "Generate resume"}
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
    </Card>
  );
}
