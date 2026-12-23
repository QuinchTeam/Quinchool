import { AsyncLocalStorage } from "node:async_hooks";
import { Global, Module } from "@nestjs/common";

import { PrismaService } from "./prisma.service";

// Workers cannot reuse sockets across requests. Each handler owns a client while
// Nest and Better Auth keep the same injected reference for the isolate lifetime.
const current = new AsyncLocalStorage<PrismaService>();

export async function withDatabase<T>(run: () => Promise<T>): Promise<T> {
  const client = new PrismaService();
  try {
    return await current.run(client, run);
  } finally {
    await client.$disconnect();
  }
}

function workerClient() {
  return new Proxy({} as PrismaService, {
    get(_target, key) {
      const client = current.getStore();
      if (!client) return undefined;
      const value = Reflect.get(client, key);
      return typeof value === "function" ? value.bind(client) : value;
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
