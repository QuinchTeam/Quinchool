"use client";

import { useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import type { ScanOptions } from "@/features/jobs-scraper/validations/scan-options";
import type { JobScraperConfig } from "@/features/jobs-scraper/validations/job-scraper-config";

const sites = {
  LinkedIn: "www.linkedin.com/jobs/view/",
  JobStreet: "ph.jobstreet.com/job/",
  "OnlineJobs.ph": "www.onlinejobs.ph/jobseekers/job/",
};

function googleLink(source: keyof typeof sites, roles: string[]) {
  const query = roles
    .map((role) => '"' + role.replaceAll('"', "") + '"')
    .join(" OR ");
  return (
    "https://www.google.com/search?" +
    new URLSearchParams({
      q: "site:" + sites[source] + " (" + query + ")",
    })
  );
}

// Plain clipboard text often drops the destination behind a search result title.
// Keep the HTML inert and put only readable text and links in the editable field.
function clipboardText(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const root = template.content;
  root
    .querySelectorAll("style,script,svg,noscript,[hidden],[aria-hidden=true]")
    .forEach((node) => node.remove());
  const links = root.querySelectorAll("a[href]");
  let count = 0;
  for (const link of links) {
    const href = link.getAttribute("href") ?? "";
    const base = "https://www.google.com";
    if (!URL.canParse(href, base)) continue;
    const target = new URL(href, base);
    const raw =
      target.pathname === "/url" && /(^|\.)google\.com$/.test(target.hostname)
        ? target.searchParams.get("q") || target.searchParams.get("url") || ""
        : target.href;
    if (!URL.canParse(raw)) continue;
    const url = new URL(raw);
    if (
      url.protocol !== "https:" ||
      !/(^|\.)(linkedin\.com|jobstreet\.com|onlinejobs\.ph)$/.test(url.hostname)
    )
      continue;
    const title = (link.querySelector("h3") ?? link).textContent
      ?.replace(/\s+/g, " ")
      .trim();
    if (!title) continue;
    link.replaceWith(
      "\n\n" + url.origin + url.pathname + "\nTitle: " + title + "\n",
    );
    count++;
  }
  if (!count) return "";
  root.querySelectorAll("br,p,div,li").forEach((node) => node.after("\n"));
  const text = root.textContent ?? "";
  return text
    .slice(text.indexOf("\n\nhttps://"))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function GoogleResults({ config }: { config: JobScraperConfig }) {
  const { control } = useFormContext<ScanOptions>();
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Open a search and copy the results with their links. Paste one or more
        groups below. Review the text before scanning.
      </p>
      <div className="flex flex-wrap gap-2">
        {config.sources.map((source) => (
          <Button
            key={source}
            size="xs"
            variant="outline"
            nativeButton={false}
            render={
              <a
                href={googleLink(source, config.roles)}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
          >
            {source}
          </Button>
        ))}
      </div>
      <FormField
        control={control}
        name="searchText"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Google results</FormLabel>
            <FormControl>
              <Textarea
                {...field}
                rows={8}
                maxLength={60000}
                placeholder="Paste results here, or put each job URL on a line followed by the title and snippet."
                onPaste={(event) => {
                  const html = event.clipboardData.getData("text/html");
                  const text = html && clipboardText(html);
                  if (!text) return;
                  event.preventDefault();
                  const { selectionStart, selectionEnd, value } =
                    event.currentTarget;
                  field.onChange(
                    value.slice(0, selectionStart) +
                      (selectionStart ? "\n\n" : "") +
                      text +
                      "\n" +
                      value.slice(selectionEnd),
                  );
                }}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}
