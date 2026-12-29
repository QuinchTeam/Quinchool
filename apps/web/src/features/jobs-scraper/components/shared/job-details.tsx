"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/ssr/ArrowSquareOut";
import { FileTextIcon } from "@phosphor-icons/react/dist/ssr/FileText";
import { useState } from "react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { AppIcon } from "@/shared/components/ui/icon";
import {
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetBody,
  SheetFooter,
} from "@/shared/components/ui/sheet";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { JOB_CLASSIFICATION_LABELS } from "../../constants/jobs";
import { useJobDetails } from "../../hooks/use-jobs-scraper.query";
import { jobSkills, normalizeTerm } from "../../matching/job-match.pure";
import type { SavedJob } from "../../types/jobs";
import { formatAge, formatDate, formatDateTime } from "../../utils/dates";
import type { JobCardProps } from "./job-card";
import { JobMatchBadge } from "./job-match-badge";
import { SourceLogo } from "./source-logo";

export function JobDetails({
  config,
  footer,
  job,
  location,
  onGenerateResume,
  isGeneratingResume,
  resumeDisabled,
}: JobCardProps & { location: string }) {
  const requiredStack = new Set(config.requiredTechnologies.map(normalizeTerm));
  const stack = [...jobSkills(job, config.requiredTechnologies).values()]
    .map((skill) => ({
      isMatch: requiredStack.has(normalizeTerm(skill)),
      skill,
    }))
    .toSorted((a, b) => Number(b.isMatch) - Number(a.isMatch));

  return (
    <>
      <SheetHeader className="gap-2">
        <SourceLogo source={job.source} />
        <SheetTitle className="text-lg font-semibold wrap-anywhere">
          {job.title}
        </SheetTitle>
        <SheetDescription className="wrap-anywhere">
          {job.company !== "Unknown" ? job.company + " · " : ""}
          {location}
        </SheetDescription>
      </SheetHeader>
      <SheetBody className="grid content-start gap-5 wrap-anywhere">
        <div className="flex flex-wrap items-center gap-2">
          <JobMatchBadge job={job} config={config} />
          <Badge
            variant={
              job.classification === "REJECTED" ? "destructive" : "secondary"
            }
          >
            {JOB_CLASSIFICATION_LABELS[job.classification]}
          </Badge>
          {job.isNew ? <Badge>New</Badge> : null}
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
        {footer}
        <JobDates job={job} />
        {stack.length ? (
          <section className="grid gap-2">
            <h3 className="font-medium">Skills</h3>
            <div className="flex flex-wrap gap-2">
              {stack.map(({ isMatch, skill }) => (
                <Badge key={skill} variant={isMatch ? "default" : "outline"}>
                  {skill}
                </Badge>
              ))}
            </div>
            {stack.some(({ isMatch }) => isMatch) ? (
              <p className="text-xs text-muted-foreground">
                Highlighted skills match your preferences.
              </p>
            ) : null}
          </section>
        ) : null}
        {job.summary && job.summary !== job.title ? (
          <section className="grid gap-2">
            <h3 className="font-medium">Summary</h3>
            <p className="leading-relaxed">{job.summary}</p>
          </section>
        ) : null}
        {job.reviewReasons.length ? (
          <section className="grid gap-2">
            <h3 className="font-medium">
              {job.classification === "REJECTED"
                ? "Why it was rejected"
                : "Review notes"}
            </h3>
            <ul className="grid list-disc gap-1.5 pl-5 text-muted-foreground marker:text-primary">
              {job.reviewReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </section>
        ) : null}
        <CapturedListing job={job} />
      </SheetBody>
      <SheetFooter className="flex-row flex-wrap justify-end gap-2">
        <Button
          size="sm"
          variant="outline"
          nativeButton={false}
          render={
            <a href={job.url} target="_blank" rel="noopener noreferrer" />
          }
        >
          View job <AppIcon icon={ArrowSquareOutIcon} />
        </Button>
        <Button
          size="sm"
          disabled={resumeDisabled}
          loading={isGeneratingResume}
          loadingText="Generating…"
          onClick={onGenerateResume}
        >
          <AppIcon icon={FileTextIcon} />
          Generate resume
        </Button>
      </SheetFooter>
    </>
  );
}

function CapturedListing({ job }: { job: SavedJob }) {
  const details = useJobDetails(job.id, job.lastSeenAt);
  const [expanded, setExpanded] = useState(false);
  if (details.isPending) return <Skeleton className="h-10 w-40" />;
  if (details.isError)
    return (
      <div className="flex items-center justify-between gap-2">
        <p role="alert">Couldn’t load the saved listing.</p>
        <Button
          size="xs"
          variant="outline"
          onClick={() => void details.refetch()}
        >
          Retry
        </Button>
      </div>
    );
  const text = details.data.description.trim();
  if (!text || text === job.title || text === "Title: " + job.title)
    return (
      <p className="text-muted-foreground">No description captured yet.</p>
    );
  return (
    <section className="grid justify-items-start gap-3">
      <Button
        size="xs"
        variant="outline"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? "Hide captured text" : "Show captured text"}
      </Button>
      {expanded ? (
        <p className="leading-relaxed whitespace-pre-line">{text}</p>
      ) : null}
    </section>
  );
}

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
      ) : (
        <JobDate
          label={`Posted on ${job.source}`}
          value="Unknown"
          age={
            job.postedText
              ? "Unverified label · " + job.postedText.split(" | Snapshot:")[0]
              : "Original posting date unavailable"
          }
        />
      )}
      {job.listingCreatedDate ? (
        <JobDate
          label={`Created on ${job.source}`}
          value={formatDate(job.listingCreatedDate)}
          age={formatAge(job.listingCreatedDate + "T00:00:00+08:00", true)}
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
        label="First seen"
        value={formatDateTime(job.firstSeenAt)}
        age={formatAge(job.firstSeenAt)}
      />
      {job.lastSeenAt !== job.firstSeenAt ? (
        <JobDate
          label="Last seen"
          value={formatDateTime(job.lastSeenAt)}
          age={formatAge(job.lastSeenAt)}
        />
      ) : null}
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
