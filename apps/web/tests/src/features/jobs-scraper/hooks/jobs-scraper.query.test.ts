import assert from "node:assert/strict";
import { QueryClient } from "@tanstack/react-query";
import { test, vi } from "vite-plus/test";
import { jobsOptions } from "@/features/jobs-scraper/hooks/jobs-scraper.query";
import { runnersOptions } from "@/features/jobs-scraper/hooks/runners.query";

test("agent checks recover after a network failure and three temporary gateway failures", async () => {
  const client = new QueryClient();
  const devices = [{ id: "paired", providers: ["codex"], online: true }];
  const send = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new TypeError("Failed to fetch"));
  for (let i = 0; i < 3; i++)
    send.mockResolvedValueOnce(new Response(null, { status: 503 }));
  send.mockResolvedValueOnce(Response.json({ data: devices }));
  try {
    const result = await client.fetchQuery({
      ...runnersOptions,
      retryDelay: 0,
    });
    assert.deepEqual(result, devices);
    assert.equal(send.mock.calls.length, 5);
    assert.ok(
      send.mock.calls.every(([, init]) => !init?.method && init?.signal),
    );
  } finally {
    client.clear();
    vi.restoreAllMocks();
  }
});

test("settings reads stop after bounded retries and never retry an expired session", async () => {
  const client = new QueryClient();
  const send = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => new Response(null, { status: 503 }));
  try {
    const read = () => client.fetchQuery({ ...jobsOptions, retryDelay: 0 });
    await assert.rejects(read(), { status: 503 });
    assert.equal(send.mock.calls.length, 5);
    send.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await assert.rejects(read(), { status: 401 });
    assert.equal(send.mock.calls.length, 6);
  } finally {
    client.clear();
    vi.restoreAllMocks();
  }
});
