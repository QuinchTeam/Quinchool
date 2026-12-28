import * as assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { env } from "../../../../src/core/config/env";
import { streamAiService } from "../../../../src/shared/clients/ai/ai-client";
import {
  AiReadinessError,
  AiServiceError,
} from "../../../../src/shared/clients/ai/ai-client.errors";

test("a completed scan survives an error while closing the connection", async (t) => {
  let closes = 0;
  const send: typeof fetch = async (url) => {
    if (String(url).endsWith("/health")) return new Response(null);
    return new Response(
      new ReadableStream({
        start(controller) {
          const bytes = new TextEncoder().encode(
            '{"type":"checkpoint","result":"Makati"}\n{"type":"result","result":"Parañaque"}\n',
          );
          for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        },
        cancel() {
          closes++;
          throw new TypeError("peer closed after the result");
        },
      }),
    );
  };
  t.mock.method(globalThis, "fetch", send);
  const checkpoints: string[] = [];
  const result = await streamAiService<string>(
    "/jobs-scraper/scan",
    {},
    "Scan failed",
    async () => {},
    (checkpoint) => checkpoints.push(checkpoint),
  );
  assert.deepEqual(checkpoints, ["Makati"]);
  assert.equal(result, "Parañaque");
  assert.equal(closes, 1);
});

for (const scenario of ["restart", "unavailable", "forbidden", "failed POST"]) {
  test(`hosted AI readiness handles ${scenario}`, async (t) => {
    const original = {
      AI_SERVICE_URL: env.AI_SERVICE_URL,
      MODAL_PROXY_TOKEN: env.MODAL_PROXY_TOKEN,
    };
    t.after(() => {
      Object.assign(env, original);
    });
    env.AI_SERVICE_URL = "https://ai.example.invalid";
    env.MODAL_PROXY_TOKEN = "fixture";
    t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 0 });
    const probes: number[] = [];
    let submissions = 0;
    const send: typeof fetch = async (url, init) => {
      if (url === `${env.AI_SERVICE_URL}/health`) {
        probes.push(Date.now());
        if (scenario === "forbidden")
          return new Response(null, { status: 403 });
        if (
          scenario === "unavailable" ||
          (scenario === "restart" && Date.now() < 35_000)
        )
          return new Response(null, { status: 503 });
        return new Response(null);
      }
      assert.equal(url, `${env.AI_SERVICE_URL}/jobs-scraper/scan`);
      assert.equal(init?.method, "POST");
      submissions++;
      if (scenario === "failed POST")
        return new Response(null, { status: 503 });
      return new Response('{"type":"result","result":"complete"}\n');
    };
    t.mock.method(globalThis, "fetch", send);
    const result = streamAiService(
      "/jobs-scraper/scan",
      {},
      "Scan failed",
      async () => {},
    );
    const outcome =
      scenario === "restart"
        ? result.catch((error: unknown) => error)
        : assert.rejects(
            result,
            scenario === "failed POST" ? AiServiceError : AiReadinessError,
          );
    for (let elapsed = 0; elapsed <= 60_000; elapsed += 500) {
      await setImmediate();
      t.mock.timers.tick(500);
    }
    if (scenario === "restart") assert.equal(await outcome, "complete");
    else await outcome;
    assert.equal(
      submissions,
      scenario === "restart" || scenario === "failed POST" ? 1 : 0,
    );
    if (scenario === "forbidden" || scenario === "failed POST")
      assert.deepEqual(probes, [0]);
    if (scenario === "unavailable")
      assert.ok(probes.at(-1)! >= 55_000 && probes.at(-1)! <= 60_000);
  });
}
