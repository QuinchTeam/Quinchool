"use client";

import { CalendarIcon } from "@phosphor-icons/react/dist/ssr/Calendar";
import { AppIcon } from "@/shared/components/ui/icon";
import { format } from "date-fns";
import * as React from "react";
import { Button } from "@/shared/components/ui/button";
import { Calendar } from "@/shared/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { cn } from "@/shared/utils/cn";

function DatePicker() {
  const [date, setDate] = React.useState<Date>();

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            className={cn(
              "w-60 justify-start text-left font-normal",
              !date && "text-muted-foreground",
            )}
          />
        }
      >
        <AppIcon icon={CalendarIcon} />
        {date ? format(date, "PPP") : <span>Pick a date</span>}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar mode="single" selected={date} onSelect={setDate} autoFocus />
      </PopoverContent>
    </Popover>
  );
}

export { DatePicker };
