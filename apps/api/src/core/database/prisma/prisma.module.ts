import { AsyncLocalStorage } from "node:async_hooks";
import { Global, Module } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";

import { env } from "../../config/env";
import { PrismaClient } from "../../../generated/prisma/client";
import { PrismaService } from "./prisma.service";

// Worker sockets belong to one request even when Nest reuses the injected client.
const postgres = new PrismaPg({ connectionString: env.DATABASE_URL });
type Driver = Awaited<ReturnType<PrismaPg["connect"]>>;
const current = new AsyncLocalStorage<Driver>();

export async function withDatabase<T>(run: () => Promise<T>): Promise<T> {
  const driver = await postgres.connect();
  try {
    return await current.run(driver, run);
  } finally {
    await driver.dispose();
  }
}

function requestDriver() {
  const adapter = current.getStore();
  if (!adapter) throw new Error("Database access outside a Worker invocation");
  return adapter;
}

function workerClient() {
  const { provider, adapterName } = postgres;
  return new PrismaClient({
    adapter: {
      provider,
      adapterName,
      connect: async () => ({
        provider,
        adapterName,
        getConnectionInfo: () => requestDriver().getConnectionInfo(),
        queryRaw: (query) => requestDriver().queryRaw(query),
        executeRaw: (query) => requestDriver().executeRaw(query),
        executeScript: (script) => requestDriver().executeScript(script),
        startTransaction: (isolation) =>
          requestDriver().startTransaction(isolation),
        dispose: async () => {},
      }),
    },
  });
}

@Global()
@Module({
  providers: [
    process.env.QUINCHOOL_WORKER === "1"
      ? { provide: PrismaService, useFactory: workerClient }
      : PrismaService,
  ],
  exports: [PrismaService],
})
export class PrismaModule {}
