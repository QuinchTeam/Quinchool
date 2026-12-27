"use client";

import { RobotIcon } from "@phosphor-icons/react/dist/ssr/Robot";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Label } from "@/shared/components/ui/label";
import { SectionCard } from "../shared/section-card";
import { alertFolder, localRunner } from "../../constants/runner";
import { useJobsScraper } from "../../hooks/use-jobs-scraper.query";
import { useIsScanning } from "../../hooks/use-scan.selector";
import { useRevokeRunner } from "../../hooks/use-runners.mutation";
import { useRunners } from "../../hooks/use-runners.query";
import { useScraperSettings } from "../../hooks/use-scraper-settings.workflow";
import { selectedAgents } from "../../schemas/scan-options";
import { formatDateTime } from "../../utils/dates";

const agentNames: Record<string, string> = {
  codex: "Codex",
  claude: "Claude",
  agy: "Antigravity",
};

export function ConnectedAgents() {
  const { data: state } = useJobsScraper();
  const isScanning = useIsScanning(state?.scan);
  const { agents, setAgents, ready } = useScraperSettings();
  const devices = useRunners();
  const revoke = useRevokeRunner();
  const error = devices.error ?? revoke.error;
  const selection = selectedAgents(devices.data ?? [], agents);

  return (
    <SectionCard icon={RobotIcon} title="Connected agents">
      {devices.data?.map((device) => {
        const selected =
          selection?.deviceId === device.id
            ? selection.providers.filter((provider) =>
                device.providers.includes(provider),
              )
            : [];
        return (
          <div key={device.id} className="grid gap-3 text-sm">
            <div>
              <p className="font-medium">
                {device.name} · {device.online ? "Online" : "Offline"}
              </p>
              <p className="text-xs text-muted-foreground">
                {device.lastSeenAt
                  ? "Last seen " + formatDateTime(device.lastSeenAt)
                  : "Waiting for this device to come online."}
              </p>
            </div>
            <fieldset
              disabled={!ready || !device.online || isScanning}
              className="grid gap-2"
            >
              <legend className="sr-only">Agents on {device.name}</legend>
              {device.providers.map((provider) => (
                <Label
                  key={provider}
                  className="mb-0 text-sm font-normal leading-normal"
                >
                  <Checkbox
                    checked={selected.includes(provider)}
                    onCheckedChange={(checked) =>
                      setAgents({
                        deviceId: device.id,
                        providers: checked
                          ? [...selected, provider]
                          : selected.filter((p) => p !== provider),
                      })
                    }
                  />
                  {agentNames[provider] ?? provider}
                </Label>
              ))}
            </fieldset>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={isScanning || revoke.isPending}
              onClick={() =>
                revoke.mutate(device.id, {
                  onSuccess: () => {
                    if (selection?.deviceId === device.id)
                      setAgents({ deviceId: "", providers: [] });
                  },
                })
              }
            >
              Revoke device
            </Button>
          </div>
        );
      })}
      <p className="text-sm text-muted-foreground">
        {devices.isPending
          ? "Checking devices…"
          : devices.data?.some((d) => d.online)
            ? `Choose agents on one computer. Scans use your selected subscriptions and send .html and .mhtml files from ${alertFolder} to Quinchool.`
            : localRunner
              ? "Run pnpm runner:local, then connect this computer to the local API."
              : "Connect a computer with Codex, Claude or Antigravity to search for jobs."}
      </p>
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
    </SectionCard>
  );
}
