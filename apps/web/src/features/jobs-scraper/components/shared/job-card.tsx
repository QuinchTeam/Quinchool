"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/ssr/ArrowSquareOut";
import { InfoIcon } from "@phosphor-icons/react/dist/ssr/Info";
import { MapPinIcon } from "@phosphor-icons/react/dist/ssr/MapPin";
import { RobotIcon } from "@phosphor-icons/react/dist/ssr/Robot";
import { SparkleIcon } from "@phosphor-icons/react/dist/ssr/Sparkle";
import { AppIcon } from "@/components/ui/icon";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { normalizeTerm } from "@/features/jobs-scraper/lib/job-match";
import { JobMatchBadge } from "@/features/jobs-scraper/components/shared/job-match-badge";
import { SourceLogo } from "@/features/jobs-scraper/components/shared/source-logo";
import { useJobsScraper } from "@/features/jobs-scraper/hooks/use-jobs-scraper";
import { JOB_CLASSIFICATION_LABELS } from "@/features/jobs-scraper/lib/constants";
import {
  formatAge,
  formatDate,
  formatDateTime,
} from "@/features/jobs-scraper/lib/date";
import type { SavedJob } from "@/features/jobs-scraper/lib/types";

const QUINCHBOT_HEADINGS: Record<SavedJob["classification"], string> = {
  MATCH: "Summary",
  POTENTIAL: "Needs review",
  REJECTED: "Why it was rejected",
};

export function JobCard({
  footer,
  isGeneratingResume = false,
  job,
  onGenerateResume,
  resumeDisabled = false,
  showClassification = false,
}: {
  footer?: ReactNode;
  isGeneratingResume?: boolean;
  job: SavedJob;
  onGenerateResume?: () => void;
  resumeDisabled?: boolean;
  showClassification?: boolean;
}) {
  // matchedSkills is the job's whole stack as the model read it, not only your matches.
  const { state } = useJobsScraper();
  const company = job.company === "Unknown" ? null : job.company;
  const location =
    job.location !== "Unknown"
      ? job.location
      : job.country !== "Unknown"
        ? job.country
        : null;
  const requiredStack = new Set(
    state?.config.requiredTechnologies.map(normalizeTerm),
  );
  // Matches first; toSorted is stable, so each group keeps the model's order.
  const stack = job.matchedSkills
    .map((skill) => ({
      isMatch: requiredStack.has(normalizeTerm(skill)),
      skill,
    }))
    .toSorted((a, b) => Number(b.isMatch) - Number(a.isMatch));

  return (
    <Card>
      <CardContent className="grid gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {state ? <JobMatchBadge job={job} config={state.config} /> : null}
            {job.isNew ? <Badge>New</Badge> : null}
            {showClassification ? (
              <Badge
                variant={
                  job.classification === "REJECTED"
                    ? "destructive"
                    : "secondary"
                }
              >
                {JOB_CLASSIFICATION_LABELS[job.classification]}
              </Badge>
            ) : null}
            {job.isManualClassification ? (
              <Badge variant="outline">Set by you</Badge>
            ) : null}
            {job.employmentType ? (
              <Badge variant="secondary">{job.employmentType}</Badge>
            ) : null}
            {job.workMode !== "Unclear" ? (
              <Badge variant="secondary">{job.workMode}</Badge>
            ) : null}
            {job.level !== "Unknown" ? (
              <Badge variant="outline">{job.level}</Badge>
            ) : null}
          </div>
          <SourceLogo source={job.source} />
        </div>

        <div className="grid gap-1">
          <h3 className="text-base font-semibold">{job.title}</h3>
          {company || location ? (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              {company ? <span>{company}</span> : null}
              {/* Pin stays full size and aligned to the first line when the location wraps. */}
              {location ? (
                <span className="flex min-w-0 items-start gap-1">
                  <AppIcon icon={MapPinIcon} className="h-lh w-4 shrink-0" />
                  <span className="min-w-0">{location}</span>
                </span>
              ) : null}
            </p>
          ) : null}
        </div>

        {job.matchedSkills.length > 0 ? (
          <div className="grid gap-2">
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              Stack
              <Tooltip>
                <TooltipTrigger
                  render={<button type="button" />}
                  aria-label="What the highlighted stack means"
                  className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <AppIcon icon={InfoIcon} className="size-4" />
                </TooltipTrigger>
                <TooltipContent>
                  Highlighted skills match your preferred stack.
                </TooltipContent>
              </Tooltip>
            </p>
            <div className="flex flex-wrap gap-2">
              {stack.map(({ isMatch, skill }) => (
                <Badge key={skill} variant={isMatch ? "default" : "outline"}>
                  {skill}
                </Badge>
              ))}
            </div>
          </div>
        ) : null}

        {/* Everything the model wrote lives here: the summary and its verdict reasons. */}
        <div className="grid gap-3 rounded-md border border-primary/30 bg-primary/5 p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium">
              {QUINCHBOT_HEADINGS[job.classification]}
            </p>
            <p className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-primary">
              <AppIcon icon={RobotIcon} className="size-5" />
              Quinchbot AI
            </p>
          </div>
          <p className="text-sm leading-relaxed">{job.summary}</p>
          {job.reviewReasons.length > 0 ? (
            <ul className="ml-2 grid list-disc gap-1.5 pl-5 text-sm text-muted-foreground marker:text-primary">
              {job.reviewReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
        </div>

        <JobDates job={job} />

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          {footer ?? <span />}
          {/* Mobile stacks the actions full width. */}
          <div className="flex flex-wrap gap-2 max-md:w-full max-md:flex-col">
            {onGenerateResume ? (
              <Button
                type="button"
                className="max-md:w-full"
                disabled={resumeDisabled}
                loading={isGeneratingResume}
                loadingText="Generating..."
                onClick={onGenerateResume}
              >
                <AppIcon icon={SparkleIcon} />
                Generate Resume
              </Button>
            ) : null}
            <a
              href={job.url}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({
                variant: "outline",
                className: "max-md:w-full",
              })}
            >
              View job
              <AppIcon icon={ArrowSquareOutIcon} />
            </a>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// The site's posted date next to our own dates shows staleness at a glance.
function JobDates({ job }: { job: SavedJob }) {
  const posted =
    job.postedAt ??
    (job.postedDate ? `${job.postedDate}T00:00:00+08:00` : null);

  return (
    <dl className="grid grid-cols-2 gap-3 rounded-md border p-3">
      {posted ? (
        <JobDate
          label={`Posted on ${job.source}`}
          value={(job.postedAt ? formatDateTime : formatDate)(posted)}
          age={formatAge(posted, !job.postedAt)}
        />
      ) : null}
      {job.listingUpdatedDate ? (
        <JobDate
          label={"Updated on " + job.source}
          value={formatDate(job.listingUpdatedDate)}
          age={formatAge(job.listingUpdatedDate + "T00:00:00+08:00", true)}
        />
      ) : null}
      <JobDate
        label="Added"
        value={formatDateTime(job.firstSeenAt)}
        age={formatAge(job.firstSeenAt)}
      />
    </dl>
  );
}

function JobDate({
  age,
  label,
  value,
}: {
  age: string | null;
  label: string;
  value: string;
}) {
  return (
    <div className="grid content-start gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value}</dd>
      {age ? <dd className="text-xs text-muted-foreground">{age}</dd> : null}
    </div>
  );
}
