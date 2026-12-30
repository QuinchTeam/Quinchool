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
import type { SavedJob } from "../../types/jobs";

export function JobMatchBadge({ job }: { job: SavedJob }) {
  const { title, matchPercent, matchedSkills, preferredSkills } = job;
  return (
    <Popover>
      <PopoverTrigger
        className={badgeVariants({ variant: "outline" })}
        aria-label={matchPercent + "% match for " + title + ". Show breakdown"}
      >
        {matchPercent}% match
        <AppIcon icon={InfoIcon} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <PopoverTitle>{matchPercent}% technology match</PopoverTitle>
        <PopoverDescription>
          {matchedSkills.length
            ? "You prefer " +
              preferredSkills.length +
              " of " +
              matchedSkills.length +
              " detected technologies. Each counts equally."
            : "No technologies detected in the available listing."}
        </PopoverDescription>
      </PopoverContent>
    </Popover>
  );
}
