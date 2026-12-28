import { NestFactory } from "@nestjs/core";
import { PrismaPg } from "@prisma/adapter-pg";
import * as assert from "node:assert/strict";
import { test } from "node:test";

test("Worker requests reuse Prisma but never another request's database connection", async (t) => {
  process.env.QUINCHOOL_WORKER = "1";
  process.env.DATABASE_URL = "postgresql://localhost/test";
  process.env.BETTER_AUTH_SECRET = "local-fixture";
  process.env.AI_SERVICE_URL = "https://ai.invalid";
  process.env.MODAL_PROXY_TOKEN = "local-fixture";
  const { PrismaModule, withDatabase } =
    await import("../../../../src/core/database/prisma/prisma.module.js");
  const { PrismaService } =
    await import("../../../../src/core/database/prisma/prisma.service.js");
  const connect = PrismaPg.prototype.connect;
  const disposed: number[] = [];
  let calls = 0;
  let initializations = 0;
  t.mock.method(PrismaPg.prototype, "connect", async function (this: PrismaPg) {
    const id = ++calls;
    const driver = await connect.call(this);
    const info = driver.getConnectionInfo.bind(driver);
    driver.getConnectionInfo = () => {
      initializations++;
      return info();
    };
    const dispose = driver.dispose.bind(driver);
    driver.dispose = async () => {
      disposed.push(id);
      await dispose();
    };
    driver.executeRaw = async () => id;
    return driver;
  });
  const app = await NestFactory.createApplicationContext(PrismaModule, {
    logger: false,
    abortOnError: false,
  });
  t.after(() => app.close());
  const db = app.get(PrismaService);
  const execute = () => db.$executeRaw`SELECT 1`;
  await withDatabase(async () => {
    const first = await execute();
    await assert.rejects(
      withDatabase(async () => {
        assert.notEqual(await execute(), first);
        throw new Error("interrupted");
      }),
      /interrupted/,
    );
    assert.equal(await execute(), first);
    assert.equal(disposed.length, 1);
  });
  assert.equal(disposed.length, 2);
  assert.equal(initializations, 1);
  await assert.rejects(async () => execute(), /outside a Worker invocation/);
});
