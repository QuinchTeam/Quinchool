import { JOB_SOURCES, JOBS_PER_PAGE } from "../constants/jobs";
import type { SavedJob } from "../types/jobs";
import type { JobListFilters, JobOrder } from "./criteria";
import { matchesFilters } from "./job-match.pure";

export function toggleSource(selected: string[], source: string) {
  if (selected.includes(source))
    return selected.filter((item) => item !== source);
  const next = [...selected, source];
  return next.length === JOB_SOURCES.length ? [] : next;
}

export function filterJobs(jobs: SavedJob[], filters: JobListFilters) {
  const saved = jobs.filter((job) => job.classification !== "REJECTED");
  const matching = saved.filter((job) => matchesFilters(job, filters));
  const sources = filters.visibleSources;
  const visible = sources?.length
    ? matching.filter((job) => sources.includes(job.source))
    : matching;
  return { total: saved.length, matching, visible };
}

function displayDate(job: SavedJob) {
  const posted = job.postedAt ?? job.postedDate;
  if (posted) return { label: "Posted", value: posted };
  if (job.listingUpdatedDate)
    return { label: "Updated", value: job.listingUpdatedDate };
  if (job.listingCreatedDate)
    return { label: "Created", value: job.listingCreatedDate };
  return { label: "First seen", value: job.firstSeenAt };
}

function listingTime(value: string) {
  return Date.parse(value.length === 10 ? value + "T00:00:00+08:00" : value);
}

export function jobRows(
  jobs: SavedJob[],
  { highestMatch, latestFirst }: JobOrder = {},
) {
  const rows = jobs.map((job) => {
    const date = displayDate(job);
    return {
      job,
      date,
      timestamp: latestFirst ? listingTime(date.value) : 0,
    };
  });
  if (highestMatch || latestFirst) {
    rows.sort(
      (a, b) =>
        (highestMatch ? b.job.matchPercent - a.job.matchPercent : 0) ||
        b.timestamp - a.timestamp,
    );
  }
  return rows;
}

export function jobPage(
  jobs: SavedJob[],
  order: JobOrder | undefined,
  requested: number,
) {
  const pageCount = Math.ceil(jobs.length / JOBS_PER_PAGE);
  const page = Math.min(requested, pageCount);
  const end = page * JOBS_PER_PAGE;
  return {
    page,
    pageCount,
    rows: jobRows(jobs, order).slice(end - JOBS_PER_PAGE, end),
  };
}
