import { JobCard } from "@/features/jobs-scraper/components/shared/job-card";
import { useResumeGeneration } from "@/features/jobs-scraper/hooks/use-resume-generation.workflow";
import type { JobScraperConfig } from "@/features/jobs-scraper/schemas/job-scraper-config";
import type { SavedJob } from "@/features/jobs-scraper/types/jobs";

export function JobSection({
  config,
  description,
  jobs,
  title,
}: {
  config: JobScraperConfig;
  description?: string;
  jobs: SavedJob[];
  title: string;
}) {
  const { generateResume, generatingJobId, isProfileLoading, isPending } =
    useResumeGeneration();

  return (
    <section className="grid gap-3">
      <div>
        <h2 className="text-base font-semibold">
          {title} <span className="text-muted-foreground">{jobs.length}</span>
        </h2>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <div className="grid gap-4">
        {jobs.map((job) => (
          <JobCard
            key={job.id}
            config={config}
            job={job}
            isGeneratingResume={generatingJobId === job.id}
            resumeDisabled={isProfileLoading || isPending}
            onGenerateResume={() => generateResume(job)}
          />
        ))}
      </div>
    </section>
  );
}
