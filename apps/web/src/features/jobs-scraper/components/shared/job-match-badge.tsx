import { InfoIcon } from "@phosphor-icons/react/dist/ssr/Info";
import { badgeVariants } from "@/shared/components/ui/badge";
import { AppIcon } from "@/shared/components/ui/icon";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { getJobMatch } from "@/features/jobs-scraper/matching/job-match.pure";
import type { SavedJob } from "@/features/jobs-scraper/types/jobs";
import type { JobScraperConfig } from "@/features/jobs-scraper/schemas/job-scraper-config";

export function JobMatchBadge({
  job,
  config,
}: {
  job: SavedJob;
  config: JobScraperConfig;
}) {
  const { percent, factors } = getJobMatch(job, config);
  return (
    <Popover>
      <PopoverTrigger
        className={badgeVariants({ variant: "outline" })}
        aria-label={percent + "% match for " + job.title + ". Show breakdown"}
      >
        {percent}% match
        <AppIcon icon={InfoIcon} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <PopoverTitle>{percent}% match with your preferences</PopoverTitle>
        {factors.length ? (
          <>
            <dl className="grid gap-2">
              {factors.map(({ label, detail }) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="shrink-0">{label}</dt>
                  <dd className="text-right wrap-anywhere">{detail}</dd>
                </div>
              ))}
            </dl>
            <PopoverDescription>
              Each category counts equally. Unconfirmed details earn no points.
              List filters have no effect on scores.
            </PopoverDescription>
          </>
        ) : (
          <PopoverDescription>
            Set your preferences to compare jobs.
          </PopoverDescription>
        )}
      </PopoverContent>
    </Popover>
  );
}
