"use client";

import { scanFeedback } from "@/features/jobs-scraper/hooks/jobs-scraper.query";

import { zodResolver } from "@hookform/resolvers/zod";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/ssr/CaretLeft";
import { FloppyDiskIcon } from "@phosphor-icons/react/dist/ssr/FloppyDisk";
import { SlidersHorizontalIcon } from "@phosphor-icons/react/dist/ssr/SlidersHorizontal";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { AppHeader } from "@/shared/components/layout/app-header";
import { ErrorState } from "@/shared/components/feedback/error-state";
import { Button } from "@/shared/components/ui/button";
import { Form } from "@/shared/components/ui/form";
import { AppIcon } from "@/shared/components/ui/icon";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { useJobsScraper } from "@/features/jobs-scraper/hooks/use-jobs-scraper.query";
import { useSaveScraperConfig } from "@/features/jobs-scraper/hooks/use-jobs-scraper.mutation";
import {
  type JobScraperConfig,
  jobScraperConfigSchema,
} from "@/features/jobs-scraper/schemas/job-scraper-config";

import {
  LevelsSection,
  RolesSection,
  TechnologiesSection,
} from "./criteria-sections";
import { LocationsSection } from "./locations-section";
import { ConnectedAgents } from "./connected-agents";
import { JobsScraperCriteria } from "../jobs-scraper-criteria";

const FORM_ID = "job-scraper-settings";

export function ScraperSettingsForm() {
  const query = useJobsScraper();
  const { data: state, isLoading, refetch } = query;
  const { error } = scanFeedback(query);
  const saveConfig = useSaveScraperConfig();
  const form = useForm<JobScraperConfig>({
    resolver: zodResolver(jobScraperConfigSchema),
    values: state?.config,
  });

  async function save(config: JobScraperConfig) {
    try {
      await saveConfig.mutateAsync(config);
      toast.success("Preferences saved");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Settings could not be saved.",
      );
    }
  }

  return (
    <>
      <div className="px-6 pt-6">
        <AppHeader
          icon={SlidersHorizontalIcon}
          title="Settings"
          description="Agents and list filters save automatically on this device. Save your preferences to update match scores."
        >
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href="/jobs-scraper" />}
          >
            <AppIcon icon={CaretLeftIcon} />
            Back to jobs
          </Button>
          <Button
            type="submit"
            form={FORM_ID}
            disabled={!state || !form.formState.isDirty}
            loading={saveConfig.isPending}
            loadingText="Saving..."
          >
            <AppIcon icon={FloppyDiskIcon} />
            Save settings
          </Button>
        </AppHeader>
      </div>

      <div className="px-6 py-6">
        {error ? (
          <ErrorState error={error} retry={() => void refetch()} />
        ) : isLoading || !state ? (
          <SettingsLoading />
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-3">
            <aside className="grid min-w-0 gap-6">
              <ConnectedAgents />
              <JobsScraperCriteria />
            </aside>
            <Form {...form}>
              <form
                id={FORM_ID}
                noValidate
                onSubmit={form.handleSubmit(save, (errors) =>
                  toast.error("Review the settings", {
                    description: Object.values(errors)[0]?.message,
                  }),
                )}
                className="grid min-w-0 gap-6 md:grid-cols-2 lg:col-span-2 lg:grid-cols-1 xl:grid-cols-2"
              >
                <LocationsSection />
                <RolesSection />
                <LevelsSection />
                <TechnologiesSection />
              </form>
            </Form>
          </div>
        )}
      </div>
    </>
  );
}

function SettingsLoading() {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {[0, 1, 2, 3].map((item) => (
        <Skeleton key={item} className="h-48 w-full" />
      ))}
    </div>
  );
}
