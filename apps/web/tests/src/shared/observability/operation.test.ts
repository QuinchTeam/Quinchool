import assert from "node:assert/strict";
import { test, vi } from "vite-plus/test";
import { pageDomain, requestName } from "@quinchool/observability";
import {
  apiFetch,
  captureOperationError,
  observeOperation,
} from "@/shared/observability/operation.ts";
import { runners } from "@/features/jobs-scraper/api/runners.api";

vi.mock("@sentry/browser", () => ({
  isInitialized: () => true,
  captureException: vi.fn(() => "a".repeat(32)),
}));

test("request names exclude IDs and raw paths in every domain", () => {
  for (const feature of [
    "career-profile",
    "profile",
    "chatbot",
    "jobs-scraper",
    "finance-tracker",
    "text-generation",
  ])
    assert.equal(
      requestName(`/${feature}/private-id`, "POST"),
      feature + ".post",
    );
  assert.equal(
    requestName("/build-resume/tailor", "POST"),
    "resume-builder.post",
  );
  assert.equal(
    requestName("/text-generation/prompt-enhancements", "POST"),
    "prompt-enhancer.post",
  );
  assert.equal(
    requestName("/api/auth/update-user", "POST"),
    "profile.update-user",
  );
  assert.equal(requestName("/api/auth/sign-in/email", "POST"), "auth.sign-in");
  assert.equal(pageDomain("/node-based-flow"), "node-based-builder");
  assert.equal(pageDomain("/private"), "application");
  assert.equal(pageDomain("/"), "dashboard");
});

test("nested errors reach Sentry once with OTel IDs and a sanitized exception", async () => {
  const { captureException } = await import("@sentry/browser");
  const error = new Error("private resume");
  await assert.rejects(
    observeOperation("dashboard.load", () =>
      observeOperation("chatbot.get", async () => {
        throw error;
      }),
    ),
    (e) => e === error,
  );
  const calls = vi.mocked(captureException).mock.calls;
  assert.equal(calls.length, 1);
  assert.equal((calls[0][0] as Error).message, "dashboard.load failed");
  assert.match(JSON.stringify(calls[0][1]), /"trace_id":"[a-f0-9]{32}"/);
  assert.ok(!JSON.stringify(calls).includes("private resume"));
});

test("only API requests propagate trace context and retain their original options", async () => {
  const response = new Response("", { status: 422 });
  const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
  try {
    const init = {
      method: "POST",
      headers: { "X-Test": "test" },
      credentials: "include" as const,
    };
    assert.equal(
      await apiFetch("http://localhost:3001/profile", init),
      response,
    );
    const headers = new Headers(sent.mock.calls[0][1]?.headers);
    const [version, traceId, spanId, flags] = (
      headers.get("traceparent") ?? ""
    ).split("-");
    assert.equal(version, "00");
    assert.match(traceId, /^[a-f0-9]{32}$/);
    assert.match(spanId, /^[a-f0-9]{16}$/);
    assert.equal(flags, "01");
    assert.equal(headers.get("X-Test"), "test");
    assert.equal(sent.mock.calls[0][1]?.credentials, "include");
    await apiFetch("https://example.org/", init);
    assert.equal(sent.mock.calls[1][1], init);
  } finally {
    vi.restoreAllMocks();
  }
});

test("runner gateway failures reach Sentry without duplicating API errors or exposing the response", async () => {
  const { captureException } = await import("@sentry/browser");
  const capture = vi.mocked(captureException);
  capture.mockClear();
  const sent = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      new Response("<html>private diagnostic</html>", {
        status: 503,
        headers: { "content-type": "text/html" },
      }),
    )
    .mockResolvedValueOnce(
      Response.json(
        { error: { code: "UNAVAILABLE", message: "private API error" } },
        { status: 503 },
      ),
    );
  try {
    for (let i = 0; i < 2; i++)
      await assert.rejects(
        observeOperation("jobs-scraper.request", () =>
          runners("/private-device", {}),
        ),
        { status: 503 },
      );
    assert.equal(sent.mock.calls.length, 2);
    assert.equal(capture.mock.calls.length, 1);
    const [error, context] = capture.mock.calls[0];
    assert.equal((error as Error).name, "GatewayError");
    assert.equal((error as Error).message, "jobs-scraper.get failed");
    assert.match(JSON.stringify(context), /"http.status_code":503/);
    assert.doesNotMatch(JSON.stringify(context), /private/);
  } finally {
    vi.restoreAllMocks();
  }
});

test("a failed agent fetch is reported once across request and render, while cancellation stays silent", async () => {
  const { captureException } = await import("@sentry/browser");
  const capture = vi.mocked(captureException);
  capture.mockClear();
  const offline = new TypeError("Failed to fetch");
  const cancelled = new DOMException("Stopped", "AbortError");
  vi.spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(offline)
    .mockRejectedValueOnce(cancelled);
  try {
    await assert.rejects(runners("", {}), (error) => error === offline);
    captureOperationError("jobs-scraper.render", offline);
    await assert.rejects(runners("", {}), (error) => error === cancelled);
    assert.equal(capture.mock.calls.length, 1);
    const [error] = capture.mock.calls[0];
    assert.equal((error as Error).name, "TypeError");
    assert.equal((error as Error).message, "jobs-scraper.get failed");
  } finally {
    vi.restoreAllMocks();
  }
});
