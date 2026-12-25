"use client";

import { ArrowClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ArrowClockwise";
import { BriefcaseIcon } from "@phosphor-icons/react/dist/ssr/Briefcase";
import { FolderSimpleIcon } from "@phosphor-icons/react/dist/ssr/FolderSimple";
import { GraduationCapIcon } from "@phosphor-icons/react/dist/ssr/GraduationCap";
import { IdentificationCardIcon } from "@phosphor-icons/react/dist/ssr/IdentificationCard";
import { WrenchIcon } from "@phosphor-icons/react/dist/ssr/Wrench";
import type { ReactNode } from "react";

import { Button } from "@/shared/components/ui/button";
import { SortableCheckboxGroup } from "@/shared/components/forms/sortable-checkbox-group";
import { AppIcon } from "@/shared/components/ui/icon";
import type { CareerProfileValues } from "@/features/career-profile";
import { EntryHeader } from "@/features/resume-builder/components/entry-header";
import { PanelSection } from "@/features/resume-builder/components/panel-section";
import {
  getResumeItemOrder,
  RESUME_CONTACT_FIELDS,
} from "@/features/resume-builder/tailoring/resume";
import type { ResumeLayout } from "@/features/resume-builder/api/resume-layout.api";
import { cn } from "@/shared/utils/cn";

const CONTACT_LABELS: Record<(typeof RESUME_CONTACT_FIELDS)[number], string> = {
  email: "Email",
  contactNumber: "Contact number",
  linkedin: "LinkedIn",
  github: "GitHub",
  personalWebsite: "Personal website",
};

export function ResumeContentToolbar({
  profile,
  excluded,
  order,
  onChange,
}: {
  profile: CareerProfileValues;
  excluded: ReadonlySet<string>;
  order: ResumeLayout["order"];
  onChange: (layout: ResumeLayout) => void;
}) {
  function setIncluded(ids: string[], included: string[]) {
    const next = new Set(excluded);
    for (const id of ids) {
      if (included.includes(id)) next.delete(id);
      else next.add(id);
    }
    onChange({ excluded: [...next], order });
  }

  function reorder(prefix: string, ids: string[]) {
    onChange({
      excluded: [...excluded],
      order: {
        ...order,
        [prefix]: ids.map((id) => Number(id.split(":").at(-1))),
      },
    });
  }

  const visibility = (id: string) => ({
    hidden: excluded.has(id),
    onToggle: () => setIncluded([id], excluded.has(id) ? [id] : []),
  });
  const section = (key: string) => visibility(`section:${key}`);
  const entry = visibility;
  const dimmed = (id: string, content: ReactNode) => (
    <div className={cn(excluded.has(id) && "opacity-50")}>{content}</div>
  );

  const list = (prefix: string, labels: string[], columns = false) => {
    // Preserve contact indices when skipping blanks so hide/order keys stay aligned.
    const items = getResumeItemOrder(labels.length, order[prefix]).flatMap(
      (index) => {
        const label = labels[index];
        return label ? [{ label, value: `${prefix}:${index}` }] : [];
      },
    );

    return (
      <div className="rounded-lg bg-muted/50 p-2">
        {/* Short skill labels use columns (two on phones, three above); bullets stay full width. */}
        <SortableCheckboxGroup
          className={cn(columns && "grid-cols-2 sm:grid-cols-3")}
          wrap={columns}
          items={items}
          value={items
            .map((item) => item.value)
            .filter((id) => !excluded.has(id))}
          onValueChange={(checked) =>
            setIncluded(
              items.map((item) => item.value),
              checked,
            )
          }
          onReorder={(ids) => reorder(prefix, ids)}
        />
      </div>
    );
  };

  const contacts = RESUME_CONTACT_FIELDS.filter((field) => profile[field]);

  return (
    <aside className="w-full shrink-0 overflow-x-hidden overflow-y-auto rounded-md border bg-card xl:max-h-full xl:w-md">
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 bg-card p-4">
        <div className="grid gap-1">
          <h2 className="font-semibold">Customize Content</h2>
          <p className="text-xs text-muted-foreground">
            Pick and reorder what shows.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!excluded.size && !Object.keys(order).length}
          onClick={() => onChange({ excluded: [], order: {} })}
        >
          <AppIcon icon={ArrowClockwiseIcon} />
          Reset
        </Button>
      </div>

      <PanelSection
        empty={!contacts.length}
        icon={IdentificationCardIcon}
        title="Personal Details"
        {...section("contact")}
      >
        {list(
          "contact",
          RESUME_CONTACT_FIELDS.map((field) =>
            profile[field] ? CONTACT_LABELS[field] : "",
          ),
          true,
        )}
      </PanelSection>

      <PanelSection
        empty={!profile.skillGroups.length}
        icon={WrenchIcon}
        title="Skills"
        {...section("skill")}
      >
        {profile.skillGroups.map((group, i) => (
          <div className="grid gap-2" key={`${group.label}-${i}`}>
            <EntryHeader title={group.label} {...entry(`skill:${i}`)} />
            {dimmed(`skill:${i}`, list(`skill:${i}`, group.skills, true))}
          </div>
        ))}
      </PanelSection>

      <PanelSection
        empty={!profile.experiences.length}
        icon={BriefcaseIcon}
        title="Experiences"
        {...section("exp")}
      >
        {profile.experiences.map((experience, i) => (
          <div
            className="grid gap-3"
            key={`${experience.companyName}-${experience.jobTitle}-${i}`}
          >
            <EntryHeader
              title={experience.jobTitle}
              subtitle={experience.companyName}
              {...entry(`exp:${i}`)}
            />
            {dimmed(
              `exp:${i}`,
              list(
                `exp:${i}`,
                experience.bullets.map((bullet) => bullet.text),
              ),
            )}
          </div>
        ))}
      </PanelSection>

      <PanelSection
        empty={!profile.projects.length}
        icon={FolderSimpleIcon}
        title="Projects"
        {...section("proj")}
      >
        {profile.projects.map((project, i) => (
          <div className="grid gap-3" key={`${project.projectName}-${i}`}>
            <EntryHeader title={project.projectName} {...entry(`proj:${i}`)} />
            {dimmed(
              `proj:${i}`,
              list(
                `proj:${i}`,
                project.bullets.map((bullet) => bullet.text),
              ),
            )}
          </div>
        ))}
      </PanelSection>

      <PanelSection
        empty={!profile.educations.length}
        icon={GraduationCapIcon}
        title="Education"
        {...section("edu")}
      >
        {list(
          "edu",
          profile.educations.map(
            (education) =>
              `${education.degree} in ${education.fieldOfStudy}, ${education.institutionName}`,
          ),
        )}
      </PanelSection>
    </aside>
  );
}
