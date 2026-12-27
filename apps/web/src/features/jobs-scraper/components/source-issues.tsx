"use client";

import { Button } from "@/shared/components/ui/button";
import {
  Popover,
  PopoverTrigger,
  PopoverTitle,
  PopoverContent,
} from "@/shared/components/ui/popover";
import type { JobSourceIssue } from "../types/jobs";

export function SourceIssues({ issues }: { issues: JobSourceIssue[] }) {
  if (!issues.length) return null;
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="link" size="xs" />}>
        Scan notes ({issues.length})
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-96 w-72 max-w-full overflow-y-auto sm:w-96"
      >
        <PopoverTitle>Scan notes</PopoverTitle>
        <ul className="grid gap-3 text-sm text-muted-foreground">
          {issues.map((issue) => (
            <li key={issue.source + issue.message}>
              <p className="font-medium text-foreground">{issue.source}</p>
              {issue.message}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
