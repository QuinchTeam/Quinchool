import { MapPinIcon } from "@phosphor-icons/react/dist/ssr/MapPin";

import { CheckboxGroupField } from "@/features/jobs-scraper/components/settings/checkbox-group-field";
import { SectionCard } from "@/features/jobs-scraper/components/shared/section-card";
import { JOB_WORK_MODES } from "@/features/jobs-scraper/constants/jobs";

export function LocationsSection() {
  return (
    <SectionCard
      icon={MapPinIcon}
      title="Work arrangements"
      description="Scans include every work arrangement in the Philippines."
    >
      <CheckboxGroupField
        label="Philippines"
        name="philippinesWorkModes"
        options={JOB_WORK_MODES}
      />
    </SectionCard>
  );
}
