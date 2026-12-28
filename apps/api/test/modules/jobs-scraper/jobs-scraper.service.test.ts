import * as assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { observeRequest } from "@quinchool/observability/server";
import type { JobsScraperRepository } from "../../../src/modules/jobs-scraper/jobs-scraper.repository";
import { JobsScraperService } from "../../../src/modules/jobs-scraper/jobs-scraper.service";
import type { RunnerRepository } from "../../../src/modules/jobs-scraper/runner.repository";

for (const ending of [
  "complete",
  "disconnect",
  "truncated",
  "wrong scan",
  "missing warning",
  "empty",
  "explicit failure",
  "canceled",
]) {
  test(`automatic scan checkpoint handles ${ending}`, async (t) => {
    const scanId = randomUUID();
    const reports: string[] = [];
    const saved: string[] = [];
    const failures: string[] = [];
    let submissions = 0;
    const send: typeof fetch = async (url, init) => {
      if (String(url).endsWith("/health")) return new Response(null);
      submissions++;
      assert.equal(JSON.parse(String(init?.body)).includeCheckpoint, true);
      const result = {
        scanId,
        scannedAt: new Date().toISOString(),
        searchResults: true,
        jobs: [{ title: "final" }],
        sourceIssues: [],
      };
      const checkpoint = JSON.stringify({
        type: "checkpoint",
        result: {
          ...result,
          scanId: ending === "wrong scan" ? randomUUID() : scanId,
          jobs: ending === "empty" ? [] : [{ title: "checkpoint" }],
          sourceIssues:
            ending === "missing warning"
              ? []
              : [{ source: "LinkedIn", message: "Incomplete details." }],
        },
      });
      if (ending === "disconnect") {
        let first = true;
        return new Response(
          new ReadableStream(
            {
              pull(controller) {
                if (first) {
                  first = false;
                  controller.enqueue(
                    new TextEncoder().encode(checkpoint + "\n"),
                  );
                } else controller.error(new TypeError("connection closed"));
              },
            },
            { highWaterMark: 0 },
          ),
        );
      }
      const last =
        ending === "complete"
          ? JSON.stringify({ type: "result", result }) + "\n"
          : ending === "explicit failure"
            ? '{"type":"error","status":504,"error":"The scan timed out."}\n'
            : '{"type":"result","result":';
      return new Response(checkpoint + "\n" + last);
    };
    t.mock.method(globalThis, "fetch", send);
    const repository = {
      claimHosted: async () => ({
        userId: "fixture",
        request: {
          scanId,
          discovery: "automatic",
          mode: "rule-based",
          providers: ["codex"],
        },
      }),
      undatedLeads: async () => [],
      setScanStep: async () => ending !== "canceled",
      failScan: async (_user: string, _id: string, message: string) => {
        failures.push(message);
        return true;
      },
      persistScan: async (
        _user: string,
        id: string,
        _date: Date,
        jobs: { title: string }[],
        issues: unknown[],
      ) => {
        assert.equal(id, scanId);
        assert.equal(issues.length, ending === "complete" ? 0 : 1);
        saved.push(...jobs.map((job) => job.title));
        return { savedCount: jobs.length };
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
          reports.push(error.name);
          return "a".repeat(32);
        },
      },
      () => service.consume(scanId),
    );
    assert.equal(submissions, 1);
    const recovered = ending === "disconnect" || ending === "truncated";
    assert.deepEqual(
      saved,
      recovered ? ["checkpoint"] : ending === "complete" ? ["final"] : [],
    );
    const failed = [
      "empty",
      "wrong scan",
      "missing warning",
      "explicit failure",
    ].includes(ending);
    assert.equal(reports.length, failed ? 1 : 0);
    assert.equal(failures.length, failed ? 1 : 0);
    if (ending === "explicit failure")
      assert.deepEqual(failures, ["The scan timed out."]);
  });
}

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
