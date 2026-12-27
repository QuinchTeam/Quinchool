import * as assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import type { JobsScraperService } from "../../../src/modules/jobs-scraper/jobs-scraper.service";
import type { RunnerRepository } from "../../../src/modules/jobs-scraper/runner.repository";
import { RunnerService } from "../../../src/modules/jobs-scraper/runner.service";

test("failed agent searches still allow public cards while export-only scans stay offline", async () => {
  const device = {
    id: randomUUID(),
    userId: randomUUID(),
    providers: ["codex"],
  };
  for (const providers of [["codex"], []]) {
    let stored: unknown;
    let queued = false;
    const repository = {
      search: async () => ({
        scanPrepared: { kind: "web-search" },
        scanRequest: {
          discovery: "automatic",
          providers,
          provider: "codex",
          deviceId: device.id,
          config: {
            roles: [],
            includedLevels: [],
            excludedLevels: [],
            requiredTechnologies: [],
            excludedTechnologies: [],
            philippinesWorkModes: [],
          },
        },
      }),
      finishSearch: async (...args: unknown[]) => {
        stored = args[3];
        return true;
      },
    };
    const scans = {
      enqueue: async () => {
        queued = true;
      },
    };
    const service = new RunnerService(
      repository as unknown as RunnerRepository,
      scans as unknown as JobsScraperService,
    );
    await service.discover(device, randomUUID(), randomUUID(), null, [], []);
    assert.equal(queued, providers.length > 0);
    if (providers.length) {
      assert.ok(stored && typeof stored === "object" && "listings" in stored);
      assert.deepEqual(stored.listings, []);
    } else {
      assert.match(String(stored), /No recent HTML exports/);
    }
  }
});
