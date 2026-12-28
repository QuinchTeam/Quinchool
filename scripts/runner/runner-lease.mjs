import { setTimeout as sleep } from "node:timers/promises";

// Only retry authenticated writes protected by the same scan ID and lease.
// A new claim could repeat a paid search, and a 409 means this lease is gone.
export function transientFailure(error) {
  return (
    error instanceof TypeError ||
    error.name === "TimeoutError" ||
    error.name === "AbortError" ||
    error.status === 408 ||
    error.status === 429 ||
    error.status >= 500
  );
}

export async function submitWithRetry(send, signal, wait = sleep) {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      return await send();
    } catch (error) {
      const retries = error.status === 429 ? 3 : 6;
      if (!transientFailure(error) || attempt >= retries) throw error;
      await wait(1000 * 2 ** attempt, undefined, { signal });
    }
  }
}

// Renew serially so a slow request cannot overlap the next heartbeat.
// Allow 15 seconds for claim latency and clock differences on the 90s lease.
export function keepLease(renew, controller, schedule = setTimeout) {
  let stopped = false;
  let lastSuccess = Date.now();
  let timer = schedule(beat, 15_000);
  async function beat() {
    if (stopped || controller.signal.aborted) return;
    const sentAt = Date.now();
    let delay = 15_000;
    try {
      await renew();
      lastSuccess = sentAt;
    } catch (error) {
      if (stopped) return;
      if (!transientFailure(error) || Date.now() - lastSuccess >= 75_000) {
        controller.abort(error);
        return;
      }
      delay = 3000;
    }
    if (!stopped && !controller.signal.aborted) timer = schedule(beat, delay);
  }
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
