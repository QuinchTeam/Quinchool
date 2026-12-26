import { type ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import * as assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import type { PrismaService } from "../../../src/core/database/prisma/prisma.service";

test("Better Auth rejects unsigned sessions before any database lookup", async () => {
  process.env.DATABASE_URL ??= "postgresql://localhost/test";
  process.env.BETTER_AUTH_SECRET = randomUUID();
  process.env.BETTER_AUTH_URL = "http://localhost:3001";
  const { createAuth } = await import("../../../src/core/auth/better-auth.js");
  const { SessionGuard } =
    await import("../../../src/core/auth/session.guard.js");
  const guard = new SessionGuard(
    new Reflector(),
    createAuth({} as PrismaService),
  );
  for (const cookie of [
    undefined,
    "better-auth.session_token=unsigned",
    "better-auth.session_token=invalid.signature",
  ]) {
    const request = { headers: { cookie } };
    const context = {
      getHandler: () => function restricted() {},
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    await assert.rejects(guard.canActivate(context), UnauthorizedException);
    assert.ok(!("userId" in request));
  }
});
