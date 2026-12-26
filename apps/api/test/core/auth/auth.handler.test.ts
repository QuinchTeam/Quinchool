import { PayloadTooLargeException } from "@nestjs/common";
import * as assert from "node:assert/strict";
import { test } from "node:test";
import { boundedAuth } from "../../../src/core/auth/auth.handler";

test("the auth adapter forwards raw bytes and caps bodies without a declared length", async () => {
  const handled: string[] = [];
  const handler = boundedAuth({
    async handler(request) {
      handled.push(await request.text());
      return new Response(null, { status: 204 });
    },
  });
  const url = "https://example.org/api/auth/sign-in/email";
  const body = '{ "name": "sample" }';
  const response = await handler(new Request(url, { method: "POST", body }));
  assert.equal(response.status, 204);
  await assert.rejects(
    handler(new Request(url, { method: "POST", body: "x".repeat(65537) })),
    PayloadTooLargeException,
  );
  await assert.rejects(
    handler(
      new Request(url, {
        method: "POST",
        body,
        headers: { "content-length": "65537" },
      }),
    ),
    PayloadTooLargeException,
  );
  assert.deepEqual(handled, [body]);
});
