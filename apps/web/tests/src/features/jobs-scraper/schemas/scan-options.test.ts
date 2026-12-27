import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import {
  canScan,
  selectedAgents,
} from "@/features/jobs-scraper/schemas/scan-options";

const device = {
  id: "paired",
  name: "Desktop",
  providers: ["codex", "claude"],
  online: true,
  lastSeenAt: null,
};

test("only selected agents on one live device can start a scan", () => {
  const selected = { deviceId: device.id, providers: ["claude"] };
  assert.equal(canScan([device], selected), true);
  assert.equal(canScan([{ ...device, online: false }], selected), false);
  assert.equal(canScan([device], { ...selected, providers: [] }), false);
  assert.equal(
    canScan([device], { ...selected, providers: ["claude", "agy"] }),
    false,
  );
  assert.equal(canScan([device], { ...selected, deviceId: "another" }), false);
  assert.equal(canScan([], null), false);
});

test("the Codex default never replaces an explicit selection", () => {
  assert.deepEqual(selectedAgents([device], null), {
    deviceId: device.id,
    providers: ["codex"],
  });
  const cleared = { deviceId: device.id, providers: [] };
  assert.deepEqual(selectedAgents([device], cleared), cleared);
  assert.equal(
    selectedAgents([{ ...device, providers: ["claude"] }], null),
    null,
  );
});
