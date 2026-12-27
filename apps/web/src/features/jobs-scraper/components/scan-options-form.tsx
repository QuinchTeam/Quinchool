"use client";

import { Label } from "@/shared/components/ui/label";
import { zodResolver } from "@hookform/resolvers/zod";
import { RobotIcon } from "@phosphor-icons/react/dist/ssr/Robot";
import { useEffect } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Form,
  FormField,
  FormItem,
  FormMessage,
} from "@/shared/components/ui/form";
import { SectionCard } from "@/features/jobs-scraper/components/shared/section-card";
import {
  alertFolder,
  localRunner,
} from "@/features/jobs-scraper/constants/runner";
import { useJobsScraper } from "@/features/jobs-scraper/hooks/use-jobs-scraper.query";
import { useIsScanning } from "@/features/jobs-scraper/hooks/use-scan.selector";
import { useStartScan } from "@/features/jobs-scraper/hooks/use-jobs-scraper.mutation";
import { useRevokeRunner } from "@/features/jobs-scraper/hooks/use-runners.mutation";
import { useRunners } from "@/features/jobs-scraper/hooks/use-runners.query";
import {
  scanOptions,
  type ScanOptions,
} from "@/features/jobs-scraper/schemas/scan-options";

const agentNames: Record<string, string> = {
  codex: "Codex",
  claude: "Claude",
  agy: "Antigravity",
};

export function ScanOptionsForm() {
  const { data: state } = useJobsScraper();
  const scan = useStartScan();
  const isScanning = useIsScanning(state?.scan);
  const devices = useRunners();
  const revoke = useRevokeRunner();
  const error = devices.error ?? revoke.error;
  const form = useForm<ScanOptions>({
    resolver: zodResolver(scanOptions),
    defaultValues: { deviceId: "", providers: [] },
  });
  const { isDirty } = form.formState;
  useEffect(() => {
    if (!devices.data || isDirty) return;
    const current = devices.data.find(
      (d) => d.id === form.getValues("deviceId") && d.online,
    );
    if (current) return;
    const first =
      devices.data.find((d) => d.online && d.providers.includes("codex")) ??
      devices.data.find((d) => d.online);
    if (first)
      form.reset({
        deviceId: first.id,
        providers: first.providers.includes("codex") ? ["codex"] : [],
      });
  }, [devices.data, form, isDirty]);

  return (
    <SectionCard icon={RobotIcon} title="Connected agents">
      <Form {...form}>
        <form
          id="scan-options"
          className="grid gap-4"
          onSubmit={form.handleSubmit((options) => {
            const device = devices.data?.find(
              (d) => d.id === options.deviceId && d.online,
            );
            if (
              !device ||
              !options.providers.every((p) => device.providers.includes(p))
            ) {
              form.setError("providers", {
                message: "Choose agents on an online device.",
              });
              return;
            }
            if (!isScanning && state)
              scan.mutate({ ...options, provider: device.providers[0] });
          })}
        >
          <FormField
            control={form.control}
            name="providers"
            render={({ field }) => (
              <FormItem>
                {devices.data
                  ?.filter((d) => d.online)
                  .map((device) => (
                    <fieldset
                      className="grid gap-2"
                      disabled={isScanning}
                      key={device.id}
                    >
                      <legend className="sr-only">{device.name}</legend>
                      {device.providers.map((provider) => (
                        <Label
                          key={provider}
                          className="mb-0 text-sm font-normal leading-normal"
                        >
                          <Checkbox
                            checked={
                              form.getValues("deviceId") === device.id &&
                              field.value.includes(provider)
                            }
                            onCheckedChange={(checked) => {
                              const selected =
                                form.getValues("deviceId") === device.id
                                  ? field.value
                                  : [];
                              form.setValue("deviceId", device.id);
                              field.onChange(
                                checked
                                  ? [...selected, provider]
                                  : selected.filter((p) => p !== provider),
                              );
                            }}
                          />
                          {agentNames[provider] ?? provider}
                          {(devices.data?.length ?? 0) > 1
                            ? " · " + device.name
                            : ""}
                        </Label>
                      ))}
                    </fieldset>
                  ))}
                <FormMessage />
              </FormItem>
            )}
          />
          <p className="text-sm text-muted-foreground">
            {devices.isPending
              ? "Checking devices…"
              : devices.data?.some((d) => d.online)
                ? `Search uses your selected subscriptions. Quinchool reads each public job page when allowed. Scans also send HTML from .html and .mhtml files in ${alertFolder} to Quinchool. Clear all agents for saved pages only.`
                : localRunner
                  ? "Run pnpm runner:local, then connect this computer to the local API."
                  : "Connect a computer with Codex, Claude or Antigravity to search for jobs."}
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
        </form>
      </Form>
    </SectionCard>
  );
}
