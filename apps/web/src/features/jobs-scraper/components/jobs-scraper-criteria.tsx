"use client";

import { FunnelIcon } from "@phosphor-icons/react/dist/ssr/Funnel";

import { Button } from "@/shared/components/ui/button";
import { AppIcon } from "@/shared/components/ui/icon";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/components/ui/sheet";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { SectionCard } from "@/features/jobs-scraper/components/shared/section-card";
import { useJobsScraper } from "@/features/jobs-scraper/hooks/use-jobs-scraper";
import { JOB_WORK_MODES } from "@/features/jobs-scraper/constants/jobs";
import {
  emptyFilters,
  type ListFilters,
} from "@/features/jobs-scraper/matching/criteria";
import { normalizeTerm } from "@/features/jobs-scraper/matching/job-match.pure";
import type { JobScraperState } from "@/features/jobs-scraper/types/jobs";
import type { JobScraperConfig } from "@/features/jobs-scraper/schemas/job-scraper-config";

export function JobsScraperCriteria(props: ListFilters) {
  const { state } = useJobsScraper();
  const criteria = state ? (
    <FilterControls state={state} {...props} />
  ) : (
    <CriteriaLoading />
  );

  // Mobile shows a button that opens the criteria in a sheet; md and up keep the card.
  return (
    <>
      <div className="max-md:hidden">
        <SectionCard icon={FunnelIcon} title="List filters">
          {criteria}
        </SectionCard>
      </div>
      <Sheet>
        <SheetTrigger
          render={<Button variant="outline" className="w-full md:hidden" />}
        >
          <AppIcon icon={FunnelIcon} />
          List filters
        </SheetTrigger>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <AppIcon icon={FunnelIcon} className="text-muted-foreground" />
              List filters
            </SheetTitle>
          </SheetHeader>
          <SheetBody className="grid content-start gap-6">{criteria}</SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}

function FilterControls({
  state,
  filters,
  setFilters,
}: ListFilters & { state: JobScraperState }) {
  const { config } = state;
  const jobs = state.jobs.filter((job) => job.classification !== "REJECTED");
  const groups: [keyof JobScraperConfig, string, readonly string[]][] = [
    ["philippinesWorkModes", "Work arrangement", JOB_WORK_MODES],
    [
      "roles",
      "Roles",
      [
        ...config.roles,
        "Frontend",
        "Backend",
        "Full stack",
        "Software",
        "Forward deployed",
        "AI",
        "Machine learning",
        "Mobile",
        "DevOps",
        "Data engineer",
        "Programmer",
      ],
    ],
    [
      "includedLevels",
      "Levels",
      [
        ...config.includedLevels,
        "Intern",
        "Entry",
        "Junior",
        "Mid",
        "Senior",
        "Lead",
        "Staff",
        "Principal",
        ...jobs.map((job) => job.level).filter((level) => level !== "Unknown"),
      ],
    ],
    [
      "requiredTechnologies",
      "Technologies",
      [
        ...config.requiredTechnologies,
        ...jobs.flatMap((job) => job.matchedSkills),
      ],
    ],
    ["excludedLevels", "Hide levels", config.excludedLevels],
    ["excludedTechnologies", "Hide technologies", config.excludedTechnologies],
  ];

  function toggle(field: keyof JobScraperConfig, value: string) {
    const current: string[] = filters[field];
    const matches = (item: string) =>
      normalizeTerm(item) === normalizeTerm(value);
    const next = current.some(matches)
      ? current.filter((item) => !matches(item))
      : [...current, value];
    setFilters({ ...filters, [field]: next });
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button size="xs" variant="outline" onClick={() => setFilters(config)}>
          Apply preferences
        </Button>
        <Button
          size="xs"
          variant="ghost"
          onClick={() => setFilters(emptyFilters)}
        >
          Clear filters
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Choose any match within a group. Filters only change this list.
      </p>
      {groups.map(([field, label, options]) => {
        const active = new Set(filters[field].map(normalizeTerm));
        const items = new Map(
          [...options, ...filters[field]].map((item) => [
            normalizeTerm(item),
            item,
          ]),
        );
        if (!items.size) return null;
        return (
          <fieldset key={field} className="min-w-0">
            <legend className="mb-2 text-xs font-medium text-muted-foreground">
              {label}
            </legend>
            <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
              {Array.from(items, ([key, item]) => (
                <Button
                  key={key}
                  type="button"
                  size="xs"
                  className="h-auto max-w-full py-1.5 wrap-anywhere whitespace-normal"
                  aria-pressed={active.has(key)}
                  variant={active.has(key) ? "default" : "outline"}
                  onClick={() => toggle(field, item)}
                >
                  {item}
                </Button>
              ))}
            </div>
          </fieldset>
        );
      })}
    </>
  );
}

function CriteriaLoading() {
  return (
    <div className="grid gap-5">
      {[0, 1, 2, 3].map((item) => (
        <div key={item} className="grid gap-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-6 w-full" />
        </div>
      ))}
    </div>
  );
}
