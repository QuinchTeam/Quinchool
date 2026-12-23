"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { useEffect } from "react";
import { useForm, useFormContext, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { GoogleResults } from "./google-results";
import { SectionCard } from "@/features/jobs-scraper/components/shared/section-card";
import {
  useJobsScraper,
  useScanStatus,
} from "@/features/jobs-scraper/hooks/use-jobs-scraper";
import { useRunners } from "@/features/jobs-scraper/hooks/use-runners";
import { getUnsetScanCriteria } from "@/features/jobs-scraper/lib/criteria";
import {
  modes,
  discoveryMethods,
  scanOptions,
  type ScanOptions,
} from "@/features/jobs-scraper/validations/scan-options";

export function ScanOptionsForm() {
  const { scan, state, cancel } = useJobsScraper();
  const { isScanning } = useScanStatus();
  const form = useForm<ScanOptions>({
    resolver: zodResolver(scanOptions),
    defaultValues: {
      mode: "rule-based",
      discovery: "codex",
      searchText: "",
      fallback: false,
      runner: "",
      url: "",
      content: "",
    },
  });
  const mode = useWatch({ control: form.control, name: "mode" });
  const discovery = useWatch({ control: form.control, name: "discovery" });

  return (
    <SectionCard icon={MagnifyingGlassIcon} title="Scan options">
      <Form {...form}>
        <form
          id="scan-options"
          onSubmit={form.handleSubmit((options) => {
            if (
              !isScanning &&
              state &&
              !getUnsetScanCriteria(state.config).length
            )
              scan.mutate(options);
          })}
        >
          <fieldset disabled={isScanning} className="grid min-w-0 gap-4">
            <FormField
              control={form.control}
              name="discovery"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Find jobs</FormLabel>
                  <Select
                    items={discoveryMethods}
                    value={field.value}
                    onValueChange={(value) => {
                      if (value) field.onChange(value);
                    }}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {Object.entries(discoveryMethods).map(([key, label]) => (
                        <SelectItem key={key} value={key}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="mode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Extraction</FormLabel>
                  <Select
                    items={modes}
                    value={field.value}
                    onValueChange={(value) => {
                      if (value) field.onChange(value);
                    }}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {Object.entries(modes).map(([key, label]) => (
                        <SelectItem key={key} value={key}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormItem>
              )}
            />
            {mode === "agentic" ||
            discovery === "codex" ||
            discovery === "refresh" ? (
              <RunnerOptions />
            ) : null}
            {mode !== "rule-based" ? (
              <FormField
                control={form.control}
                name="fallback"
                render={({ field }) => (
                  <FormItem className="flex items-center">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                    <FormLabel>Use rules if extraction fails</FormLabel>
                  </FormItem>
                )}
              />
            ) : null}
            {discovery === "google" && state ? (
              <GoogleResults config={state.config} />
            ) : null}
            {discovery === "listing" ? (
              <>
                <FormField
                  control={form.control}
                  name="url"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Listing URL</FormLabel>
                      <FormControl>
                        <Input {...field} type="url" placeholder="https://" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="content"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Listing text</FormLabel>
                      <FormControl>
                        <Textarea {...field} maxLength={30000} rows={5} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </>
            ) : null}
            {cancel.error ? <p role="alert">{cancel.error.message}</p> : null}
          </fieldset>
        </form>
      </Form>
    </SectionCard>
  );
}

function RunnerOptions() {
  const { control, setValue } = useFormContext<ScanOptions>();
  const discovery = useWatch({ control, name: "discovery" });
  const automatic = discovery === "codex" || discovery === "refresh";
  const agentic = useWatch({ control, name: "mode" }) === "agentic";
  const selected = useWatch({ control, name: "runner" });
  const { devices, revoke } = useRunners();
  const options: Record<string, string> = Object.fromEntries(
    (devices.data ?? []).flatMap((device) =>
      device.online && (!automatic || device.providers.includes("codex"))
        ? device.providers
            .filter((provider) => agentic || provider === "codex")
            .map(
              (provider) =>
                [
                  device.id + "/" + provider,
                  device.name + " · " + provider,
                ] as const,
            )
        : [],
    ),
  );
  const available = Object.keys(options).length > 0;
  const missing = Boolean(selected && !options[selected] && devices.isSuccess);
  useEffect(() => {
    if (missing) setValue("runner", "");
  }, [missing, setValue]);
  const error = devices.error ?? revoke.error;
  return (
    <>
      <FormField
        control={control}
        name="runner"
        render={({ field }) => (
          <FormItem>
            <FormLabel>
              {agentic ? "Device and extraction provider" : "Search device"}
            </FormLabel>
            <Select
              disabled={!available}
              items={options}
              value={options[field.value] ? field.value : null}
              onValueChange={(value) => field.onChange(value ?? "")}
            >
              <FormControl>
                <SelectTrigger className="w-full">
                  <SelectValue
                    placeholder={
                      available
                        ? "Choose a runner"
                        : devices.isPending
                          ? "Checking devices…"
                          : automatic
                            ? "No Codex runner online"
                            : "No runners online"
                    }
                  />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {Object.entries(options).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {String(label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
      <p className="text-sm text-muted-foreground">
        {discovery === "refresh"
          ? "Codex checks up to eight saved matches per selected board by job ID. It uses your ChatGPT allowance. Keep the paired computer awake."
          : automatic
            ? "Codex searches each board, then looks up job details. Both steps use your ChatGPT allowance. Keep the paired computer awake."
            : available
              ? "The selected CLI receives the listing text. Keep your computer awake during scans."
              : "Connect this computer to use a local CLI. The runner must be installed and running."}
      </p>
      {devices.data?.map((device) => (
        <div key={device.id} className="grid gap-2 text-sm">
          <span>
            {device.name} · {device.online ? "Online" : "Offline"}
          </span>
          <span>
            {device.lastSeenAt
              ? "Last seen " + new Date(device.lastSeenAt).toLocaleString()
              : "Waiting for this device to come online."}
          </span>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => revoke.mutate(device.id)}
          >
            Revoke device
          </Button>
        </div>
      ))}
      <Button
        type="button"
        size="sm"
        variant="outline"
        nativeButton={false}
        render={
          <a
            href="/jobs-scraper/connect#start"
            target="_blank"
            rel="noopener noreferrer"
          />
        }
      >
        Connect device
      </Button>
      {error ? <p role="alert">{error.message}</p> : null}
    </>
  );
}
