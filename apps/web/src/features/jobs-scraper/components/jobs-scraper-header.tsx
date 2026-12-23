"use client";

import { ArrowClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ArrowClockwise";
import { BriefcaseIcon } from "@phosphor-icons/react/dist/ssr/Briefcase";
import { ListChecksIcon } from "@phosphor-icons/react/dist/ssr/ListChecks";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { SlidersHorizontalIcon } from "@phosphor-icons/react/dist/ssr/SlidersHorizontal";
import Link from "next/link";

import { AppHeader } from "@/components/shared/app-header";
import { Button } from "@/components/ui/button";
import { AppIcon } from "@/components/ui/icon";
import {
  useJobsScraper,
  useScanStatus,
} from "@/features/jobs-scraper/hooks/use-jobs-scraper";
import { getUnsetScanCriteria } from "@/features/jobs-scraper/lib/criteria";

export function JobsScraperHeader() {
  const { cancel, state } = useJobsScraper();
  const { isScanning } = useScanStatus();
  const activeId = state?.scan.id;
  const unsetCriteria = state ? getUnsetScanCriteria(state.config) : [];

  return (
    <AppHeader
      icon={BriefcaseIcon}
      title="Jobs Scraper"
      description="Scan job boards and save the listings that match your criteria."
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
        Edit criteria
      </Button>
      {isScanning && activeId ? (
        <Button
          variant="outline"
          loading={cancel.isPending}
          onClick={() => cancel.mutate(activeId)}
        >
          Cancel scan
        </Button>
      ) : null}
      <Button
        form="scan-options"
        type="submit"
        disabled={!state || unsetCriteria.length > 0}
        loading={isScanning}
        loadingText="Scanning job boards..."
      >
        <AppIcon
          icon={state?.lastScannedAt ? ArrowClockwiseIcon : MagnifyingGlassIcon}
        />
        {state?.lastScannedAt ? "Scan again" : "Scan jobs"}
      </Button>
    </AppHeader>
  );
}
