import {
  ConflictException,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { domainLog } from "@quinchool/observability/server";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Prisma } from "../../generated/prisma/client";
import { PrismaService } from "../../core/database/prisma/prisma.service";
import {
  scanRequestSchema,
  type ScanOptions,
  type BoardSearchStats,
} from "./jobs-scraper.contract";
import { activeLease, clearScan } from "./jobs-scraper.repository";
import { JobsScraperService } from "./jobs-scraper.service";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const onlineSince = () => new Date(Date.now() - 90_000);
const leaseExpiry = () => new Date(Date.now() + 90_000);

@Injectable()
export class RunnerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scans: JobsScraperService,
  ) {}

  // Only the local runner knows the verifier behind the approved challenge.
  async pairing(userId: string, challenge: string) {
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    await this.prisma.$transaction([
      this.prisma.runnerDevice.deleteMany({
        where: { userId, tokenHash: null },
      }),
      this.prisma.runnerDevice.create({
        data: { userId, pairingHash: challenge, expiresAt, providers: [] },
      }),
    ]);
  }

  async pair(verifier: string, name: string, providers: string[]) {
    const token = randomBytes(32).toString("hex");
    const result = await this.prisma.runnerDevice.updateMany({
      where: {
        pairingHash: digest(verifier),
        expiresAt: { gt: new Date() },
        tokenHash: null,
      },
      data: { pairingHash: null, tokenHash: digest(token), name, providers },
    });
    if (!result.count)
      throw new UnauthorizedException(
        "Connection approval expired. Start again.",
      );
    return { token };
  }

  async list(userId: string) {
    const devices = await this.prisma.runnerDevice.findMany({
      where: { userId, tokenHash: { not: null } },
      select: { id: true, name: true, providers: true, lastSeenAt: true },
      orderBy: { lastSeenAt: "desc" },
    });
    return devices.map((device) => ({
      ...device,
      online: !!device.lastSeenAt && device.lastSeenAt > onlineSince(),
      lastSeenAt: device.lastSeenAt?.toISOString() ?? null,
    }));
  }

  async requireOnline(userId: string, options: ScanOptions) {
    if (
      !options.provider ||
      !options.deviceId ||
      !(await this.prisma.runnerDevice.count({
        where: {
          userId,
          id: options.deviceId,
          lastSeenAt: { gt: onlineSince() },
          tokenHash: { not: null },
          providers: {
            hasEvery:
              options.discovery === "codex"
                ? ["codex", options.provider]
                : (options.providers ?? [options.provider]),
          },
        },
      }))
    ) {
      throw new UnprocessableEntityException(
        "Select an online runner and available provider.",
      );
    }
  }

  async revoke(userId: string, id: string) {
    await this.prisma.$transaction([
      this.prisma.runnerDevice.deleteMany({ where: { userId, id } }),
      this.prisma.jobScraperConfig.updateMany({
        where: { userId, scanDeviceId: id, scanStatus: "RUNNING" },
        data: {
          ...clearScan,
          scanStatus: "FAILED",
          scanError: "Runner revoked.",
        },
      }),
    ]);
  }

  private async authenticate(header: string, providers?: string[]) {
    if (!/^Bearer [a-f0-9]{64}$/.test(header ?? ""))
      throw new UnauthorizedException();
    const [device] = await this.prisma.runnerDevice.updateManyAndReturn({
      where: { tokenHash: digest(header.slice(7)) },
      data: { lastSeenAt: new Date(), ...(providers && { providers }) },
      select: { id: true, userId: true },
    });
    if (!device) throw new UnauthorizedException("Runner revoked.");
    return device;
  }

  async claim(header: string, providers: string[], webSearch: boolean) {
    const { id, userId } = await this.authenticate(header, providers);
    const now = new Date();
    const lease = randomUUID();
    const [row] = await this.prisma.jobScraperConfig.updateManyAndReturn({
      where: {
        userId,
        scanDeviceId: id,
        scanStatus: "RUNNING",
        scanDeadline: { gt: now },
        scanPrepared: { not: Prisma.DbNull },
        ...(webSearch ? {} : { scanStep: "ANALYZING" }),
        OR: [
          { scanLeaseUntil: null },
          { scanStep: "ANALYZING", scanLeaseUntil: { lte: now } },
        ],
        AND: [
          {
            OR: providers.map((provider) => ({
              scanRequest: { path: ["provider"], equals: provider },
            })),
          },
        ],
      },
      data: { scanLeaseId: lease, scanLeaseUntil: leaseExpiry() },
      select: {
        scanRequest: true,
        scanPrepared: true,
        scanDeadline: true,
        activeScanId: true,
        scanStep: true,
      },
    });
    if (!row) return null;
    const request = scanRequestSchema.parse(row.scanRequest);
    const task = {
      scanId: row.activeScanId,
      lease,
      deadline: row.scanDeadline,
    };
    if (row.scanStep === "SEARCHING") {
      domainLog("info", "jobs-scraper.search.claimed", {
        domain: "jobs-scraper",
        scanId: row.activeScanId ?? "unknown",
        providerCount: request.providers?.length ?? 1,
      });
      const { sources } = request.config;
      return {
        ...task,
        kind: "web-search",
        provider:
          request.discovery === "automatic" ? request.provider : "codex",
        providers:
          request.discovery === "automatic" ? request.providers : undefined,
        criteria: {
          scannedAt: request.scannedAt,
          sources,
          targets: request.targets,
        },
      };
    }
    return {
      ...task,
      kind: "listing-facts",
      provider: request.provider,
      documents: (row.scanPrepared as { documents: unknown[] }).documents,
    };
  }

  async renew(
    header: string,
    scanId: string,
    lease: string,
    completed: number,
  ) {
    const { id, userId } = await this.authenticate(header);
    const result = await this.prisma.jobScraperConfig.updateMany({
      where: { ...activeLease(userId, scanId, lease), scanDeviceId: id },
      data: { scanLeaseUntil: leaseExpiry(), scanStepCount: completed },
    });
    if (!result.count)
      throw new ConflictException(
        "The lease expired or the scan was cancelled.",
      );
    return { active: true };
  }

  async discover(
    header: string,
    scanId: string,
    lease: string,
    listings: { url: string; content: string }[] | null,
    stats: BoardSearchStats[],
    alertHtml: string[],
  ) {
    const { id, userId } = await this.authenticate(header);
    const where = {
      ...activeLease(userId, scanId, lease),
      scanDeviceId: id,
      scanStep: "SEARCHING",
      scanPrepared: { path: ["kind"], equals: "web-search" },
    };
    const row = await this.prisma.jobScraperConfig.findFirst({
      where,
      select: { scanRequest: true },
    });
    if (!row) throw new ConflictException("Inactive search lease.");
    const request = scanRequestSchema.parse(row.scanRequest);
    if (request.discovery !== "codex" && request.discovery !== "automatic")
      throw new ConflictException("Unexpected discovery result.");
    const alertsOnly =
      request.discovery === "automatic" && !request.providers?.length;
    if (request.discovery === "automatic" && alertHtml.length) {
      request.alertHtml = alertHtml;
      listings ??= [];
    }
    if (listings && request.refresh) {
      // A refresh cannot introduce new jobs or mix evidence across users.
      const saved = await this.prisma.scrapedJob.findMany({
        where: {
          userId,
          isSearchResult: true,
          url: { in: request.targets?.map((target) => target.url) ?? [] },
        },
        select: { url: true, description: true },
      });
      const previous = new Map(saved.map((job) => [job.url, job.description]));
      listings = listings
        .filter((job) => previous.has(job.url))
        .map((job) => {
          const lines = new Set(
            [job.content, previous.get(job.url) ?? ""].join("\n").split("\n"),
          );
          return {
            url: job.url,
            content: [...lines].join("\n").slice(0, 6000),
          };
        });
    }
    // Release this lease before the queue claims the validated request.
    const updated = await this.prisma.jobScraperConfig.updateMany({
      where: { ...where, ...activeLease(userId, scanId, lease) },
      data:
        listings === null
          ? {
              ...clearScan,
              scanStatus: "FAILED",
              scanError: alertsOnly
                ? "No recent HTML exports in ~/.quinchool/job-alerts. Select an agent or save a job alert first."
                : "Search failed. Check each connected agent’s sign-in and usage limits.",
            }
          : {
              scanRequest: {
                ...request,
                listings,
                failedSources: alertsOnly
                  ? []
                  : stats.filter((s) => s.failed).map((s) => s.source),
              },
              scanPrepared: Prisma.DbNull,
              scanLeaseId: null,
              scanLeaseUntil: null,
              scanStep: "READING",
              scanStepCount: listings.length,
            },
    });
    if (!updated.count) throw new ConflictException("Inactive search lease.");
    for (const {
      source,
      searches,
      returned,
      accepted,
      failed,
      enriched,
      enrichmentFailed,
      failedProviders,
    } of stats) {
      domainLog(
        failed || !accepted || enrichmentFailed ? "warn" : "info",
        "jobs-scraper.discovery." + source,
        {
          domain: "jobs-scraper",
          scanId,
          searches,
          returned,
          accepted,
          enriched,
          enrichmentFailed: Number(enrichmentFailed),
          failedProviders: failedProviders.join(","),
          failed: Number(failed),
        },
      );
    }
    if (listings !== null) await this.scans.enqueue(userId, scanId);
    return { accepted: true };
  }

  async submit(
    header: string,
    scanId: string,
    lease: string,
    evidence: unknown[],
  ) {
    const { id, userId } = await this.authenticate(header);
    const row = await this.prisma.jobScraperConfig.findFirst({
      where: {
        ...activeLease(userId, scanId, lease),
        scanDeviceId: id,
        scanStep: "ANALYZING",
        scanPrepared: { not: Prisma.DbNull },
      },
      select: { scanRequest: true, scanPrepared: true },
    });
    if (!row) throw new ConflictException("Inactive scan or lease.");
    const result = await this.scans.grade(
      row.scanRequest,
      row.scanPrepared,
      evidence,
    );
    if (!(await this.scans.save(userId, scanId, lease, result, id))) {
      throw new ConflictException(
        "Scan already completed, expired or cancelled.",
      );
    }
    return { saved: true };
  }
}
