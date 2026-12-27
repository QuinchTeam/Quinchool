import { z } from "zod";
import type { Device } from "../api/runners.api";

const scanOptions = z.object({
  deviceId: z.string().min(1),
  providers: z.array(z.string()).min(1).max(3),
});

export type ScanOptions = z.infer<typeof scanOptions>;

export function selectedAgents(
  devices: Device[],
  selection: ScanOptions | null,
) {
  if (selection) return selection;
  const first = devices.find(
    (device) => device.online && device.providers.includes("codex"),
  );
  return first ? { deviceId: first.id, providers: ["codex"] } : null;
}

export function canScan(
  devices: Device[],
  selection: ScanOptions | null,
): selection is ScanOptions {
  if (!selection || !scanOptions.safeParse(selection).success) return false;
  return devices.some(
    (device) =>
      device.id === selection.deviceId &&
      device.online &&
      selection.providers.every((provider) =>
        device.providers.includes(provider),
      ),
  );
}
