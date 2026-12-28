import assert from "node:assert/strict";
import test from "node:test";
import { keepLease, submitWithRetry } from "../../runner/runner-lease.mjs";

test("a dropped heartbeat retries without cancelling running searches", async () => {
  const controller = new AbortController();
  let callback;
  let delay;
  let calls = 0;
  const stop = keepLease(
    async () => {
      calls++;
      if (calls === 1) throw new TypeError("fetch failed");
      if (calls === 3) throw Object.assign(new Error(), { status: 409 });
    },
    controller,
    (fn, ms) => {
      callback = fn;
      delay = ms;
    },
  );
  assert.equal(delay, 15000);
  await callback();
  assert.equal(controller.signal.aborted, false);
  assert.equal(delay, 3000);
  await callback();
  assert.equal(delay, 15000);
  await callback();
  assert.equal(controller.signal.aborted, true);
  stop();
});

test("retry only transient submissions with a bounded backoff", async () => {
  const signal = new AbortController().signal;
  const waits = [];
  let calls = 0;
  const result = await submitWithRetry(
    async () => {
      if (++calls < 3) throw Object.assign(new Error(), { status: 503 });
      return "accepted";
    },
    signal,
    async (ms) => waits.push(ms),
  );
  assert.deepEqual(waits, [1000, 2000]);
  assert.equal(result, "accepted");
  for (const status of [401, 403, 409, 422, 429, 503]) {
    calls = 0;
    await assert.rejects(
      submitWithRetry(
        async () => {
          calls++;
          throw Object.assign(new Error(), { status });
        },
        signal,
        async () => {},
      ),
    );
    assert.equal(calls, status === 503 ? 7 : status === 429 ? 4 : 1);
  }
});

test("a completed search survives four gateway failures under the same lease", async () => {
  const waits = [];
  let calls = 0;
  const result = await submitWithRetry(
    async () => {
      if (++calls <= 4) throw Object.assign(new Error(), { status: 503 });
      return "submitted";
    },
    new AbortController().signal,
    async (ms) => waits.push(ms),
  );
  assert.equal(result, "submitted");
  assert.deepEqual(waits, [1000, 2000, 4000, 8000]);
});

test("cancellation stops retries and a late heartbeat cannot cancel a completed task", async () => {
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(
    submitWithRetry(
      async () => {
        calls++;
        throw new TypeError("offline");
      },
      controller.signal,
      async () => controller.abort(),
    ),
    { name: "AbortError" },
  );
  assert.equal(calls, 1);

  const finished = new AbortController();
  let tick;
  const stop = keepLease(
    async () => {
      stop();
      throw Object.assign(new Error(), { status: 409 });
    },
    finished,
    (fn) => {
      tick = fn;
    },
  );
  await tick();
  assert.equal(finished.signal.aborted, false);
});
