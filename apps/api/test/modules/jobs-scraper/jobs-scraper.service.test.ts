import * as assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { observeRequest } from "@quinchool/observability/server";
import type { JobsScraperRepository } from "../../../src/modules/jobs-scraper/jobs-scraper.repository";
import { JobsScraperService } from "../../../src/modules/jobs-scraper/jobs-scraper.service";
import type { RunnerRepository } from "../../../src/modules/jobs-scraper/runner.repository";

for (const ending of ["eof", "disconnect", "timeout", "cancel", "complete"]) {
  test(`hosted scan processes HTTP 200 once and handles ${ending}`, async (t) => {
    const scanId = randomUUID();
    const reports: Error[] = [];
    const failures: string[] = [];
    let submissions = 0;
    let saves = 0;
    const send: typeof fetch = async (url, init) => {
      assert.ok(typeof url === "string");
      if (url.endsWith("/health")) return new Response(null);
      assert.ok(url.endsWith("/jobs-scraper/scan"));
      assert.equal(init?.method, "POST");
      assert.equal(JSON.parse(String(init.body)).scanId, scanId);
      submissions++;
      const step = '{"type":"step","step":"READING","count":1}\n';
      if (ending === "disconnect") {
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(step));
            },
            pull(controller) {
              controller.error(new TypeError("private connection details"));
            },
          }),
        );
      }
      if (ending === "timeout") {
        return new Response(
          step +
            '{"type":"error","status":504,"error":"The scan timed out."}\n',
        );
      }
      if (ending === "complete") {
        const result = {
          scanId,
          scannedAt: new Date().toISOString(),
          jobs: [],
        };
        return new Response(
          step + JSON.stringify({ type: "result", result }) + "\n",
        );
      }
      return new Response(step);
    };
    t.mock.method(globalThis, "fetch", send);
    const repository = {
      claimHosted: async () => ({
        userId: "private-user",
        request: { scanId },
      }),
      setScanStep: async () => ending !== "cancel",
      failScan: async (_user: string, _id: string, message: string) => {
        failures.push(message);
        return true;
      },
      persistScan: async () => {
        saves++;
        return { savedCount: 0 };
      },
    };
    const service = new JobsScraperService(
      repository as unknown as JobsScraperRepository,
      {} as RunnerRepository,
    );
    await observeRequest(
      {
        service: "api",
        queue: true,
        name: "jobs-scraper.consume",
        scanId,
        capture: (error) => {
          reports.push(error);
          return "a".repeat(32);
        },
      },
      () => service.consume(scanId),
    );
    assert.equal(submissions, 1);
    assert.equal(saves, ending === "complete" ? 1 : 0);
    if (ending === "cancel" || ending === "complete") {
      assert.deepEqual(failures, []);
      assert.deepEqual(reports, []);
    } else if (ending === "timeout") {
      assert.deepEqual(failures, ["The scan timed out."]);
      assert.deepEqual(
        reports.map((error) => error.name),
        ["AiServiceError"],
      );
    } else {
      assert.deepEqual(
        reports.map((error) => error.name),
        ["AiStreamInterruptedError"],
      );
      assert.equal(reports[0].message, "jobs-scraper.consume failed");
      assert.doesNotMatch(reports[0].stack ?? "", /private/);
      assert.deepEqual(failures, [
        "The AI connection closed before the scan finished. Try again.",
      ]);
    }
  });
}
