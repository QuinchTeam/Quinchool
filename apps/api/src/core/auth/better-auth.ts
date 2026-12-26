import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";

import { env } from "../config/env";
import type { PrismaService } from "../database/prisma/prisma.service";
import { domainLog } from "@quinchool/observability/server";

export type Auth = ReturnType<typeof createAuth>;
export const AUTH = Symbol("BetterAuth");

// Reuse Nest's Prisma client so auth shares the connection pool.
export function createAuth(prisma: PrismaService) {
  return betterAuth({
    logger: {
      log: (level) =>
        domainLog(
          level === "error" ? "error" : level === "warn" ? "warn" : "info",
          "auth.message",
          { domain: "auth" },
        ),
    },
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    // Trust the web origin so cross-origin session cookies are accepted.
    trustedOrigins: [env.WEB_ORIGIN],
    rateLimit: { enabled: true },
    database: prismaAdapter(prisma, {
      provider: "postgresql",
    }),
    advanced: {
      ipAddress: { ipAddressHeaders: ["x-quinchool-client-ip"] },
      // Share cookies with the web subdomain so its proxy can read the session.
      crossSubDomainCookies: env.COOKIE_DOMAIN
        ? { enabled: true, domain: env.COOKIE_DOMAIN }
        : { enabled: false },
    },
    emailAndPassword: {
      enabled: true,
      sendResetPassword: async ({ url }) => {
        domainLog("warn", "auth.password-reset.delivery-unconfigured", {
          domain: "auth",
        });
        // Password reset links are credentials. Only the local dev mailbox may contain them.
        if (
          process.env.NODE_ENV !== "production" &&
          process.env.QUINCHOOL_WORKER !== "1"
        ) {
          const { writeFile } = await import("node:fs/promises");
          await writeFile(".dev-reset-link", url, { mode: 0o600 });
        }
      },
    },
  });
}
