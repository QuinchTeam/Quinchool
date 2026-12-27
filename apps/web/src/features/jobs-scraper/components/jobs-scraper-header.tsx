"use client";

import { toast } from "sonner";

import { ArrowClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ArrowClockwise";
import { BriefcaseIcon } from "@phosphor-icons/react/dist/ssr/Briefcase";
import { ListChecksIcon } from "@phosphor-icons/react/dist/ssr/ListChecks";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { SlidersHorizontalIcon } from "@phosphor-icons/react/dist/ssr/SlidersHorizontal";
import Link from "next/link";

import { AppHeader } from "@/shared/components/layout/app-header";
import { Button } from "@/shared/components/ui/button";
import { AppIcon } from "@/shared/components/ui/icon";
import { useCancelScan } from "@/features/jobs-scraper/hooks/use-jobs-scraper.mutation";
import { useJobsScraper } from "@/features/jobs-scraper/hooks/use-jobs-scraper.query";
import { useIsScanning } from "@/features/jobs-scraper/hooks/use-scan.selector";
import { useJobScan } from "../hooks/use-job-scan.workflow";

export function JobsScraperHeader() {
  const { data: state } = useJobsScraper();
  const cancel = useCancelScan();
  const { startScan, checkingAgents } = useJobScan();
  const isScanning = useIsScanning(state?.scan);
  const activeId = state?.scan.id;

  return (
    <AppHeader
      icon={BriefcaseIcon}
      title="Jobs Scraper"
      description="Philippine developer jobs · Last 7 days and undated leads"
    >
      <Button
        variant="outline"
        nativeButton={false}
        render={<Link href="/jobs-scraper/review" />}
      >
        <AppIcon icon={ListChecksIcon} />
        Review scan
        {state ? ` (${state.classificationCounts.REJECTED})` : ""}
      </Button>
      <Button
        variant="outline"
        nativeButton={false}
        render={<Link href="/jobs-scraper/settings" />}
      >
        <AppIcon icon={SlidersHorizontalIcon} />
        Settings
      </Button>
      {isScanning && activeId ? (
        <Button
          variant="outline"
          loading={cancel.isPending}
          onClick={() =>
            cancel.mutate(activeId, {
              onError: (error) => toast.error(error.message),
            })
          }
        >
          Cancel scan
        </Button>
      ) : null}
      <Button
        onClick={startScan}
        disabled={!state || checkingAgents}
        loading={isScanning}
        loadingText="Scanning jobs..."
      >
        <AppIcon
          icon={state?.lastScannedAt ? ArrowClockwiseIcon : MagnifyingGlassIcon}
        />
        {state?.lastScannedAt ? "Scan again" : "Scan jobs"}
      </Button>
    </AppHeader>
  );
}
