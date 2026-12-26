import { Injectable, UnprocessableEntityException } from "@nestjs/common";
import { Prisma } from "../../generated/prisma/client";
import { PrismaService } from "../../core/database/prisma/prisma.service";
import { activeLease, clearScan } from "./jobs-scraper.repository";
import type { ScanOptions, ScanRequest } from "./jobs-scraper.contract";
import type { RunnerDevice } from "./runner.contract";

export const onlineSince = () => new Date(Date.now() - 90_000);
const leaseExpiry = () => new Date(Date.now() + 90_000);

function activeSearch(
  { id, userId }: RunnerDevice,
  scanId: string,
  lease: string,
) {
  return {
    ...activeLease(userId, scanId, lease),
    scanDeviceId: id,
    scanStep: "SEARCHING",
    scanPrepared: { path: ["kind"], equals: "web-search" },
  };
}

@Injectable()
export class RunnerRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createPairing(userId: string, challenge: string, expiresAt: Date) {
    await this.prisma.$transaction([
      this.prisma.runnerDevice.deleteMany({
        where: { userId, tokenHash: null },
      }),
      this.prisma.runnerDevice.create({
        data: { userId, pairingHash: challenge, expiresAt, providers: [] },
      }),
    ]);
  }

  async pair(
    pairingHash: string,
    tokenHash: string,
    name: string,
    providers: string[],
  ) {
    const result = await this.prisma.runnerDevice.updateMany({
      where: {
        pairingHash,
        expiresAt: { gt: new Date() },
        tokenHash: null,
      },
      data: { pairingHash: null, tokenHash, name, providers },
    });
    return result.count > 0;
  }

  list(userId: string) {
    return this.prisma.runnerDevice.findMany({
      where: { userId, tokenHash: { not: null } },
      select: { id: true, name: true, providers: true, lastSeenAt: true },
      orderBy: { lastSeenAt: "desc" },
    });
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

  async authenticate(tokenHash: string) {
    const [device] = await this.prisma.runnerDevice.updateManyAndReturn({
      where: { tokenHash },
      data: { lastSeenAt: new Date() },
      select: { id: true, userId: true, providers: true },
    });
    return device;
  }

  async claim(
    device: RunnerDevice,
    providers: string[],
    webSearch: boolean,
    lease: string,
  ) {
    const { id, userId } = device;
    if (device.providers.join() !== providers.join()) {
      await this.prisma.runnerDevice.updateMany({
        where: { id, userId, tokenHash: { not: null } },
        data: { providers },
      });
    }
    const now = new Date();
    const [row] = await this.prisma.jobScraperConfig.updateManyAndReturn({
      where: {
        userId,
        scanDeviceId: id,
        activeScanId: { not: null },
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
    return row;
  }

  async renew(
    { id, userId }: RunnerDevice,
    scanId: string,
    lease: string,
    completed: number,
  ) {
    const result = await this.prisma.jobScraperConfig.updateMany({
      where: { ...activeLease(userId, scanId, lease), scanDeviceId: id },
      data: { scanLeaseUntil: leaseExpiry(), scanStepCount: completed },
    });
    return result.count > 0;
  }

  search(device: RunnerDevice, scanId: string, lease: string) {
    return this.prisma.jobScraperConfig.findFirst({
      where: activeSearch(device, scanId, lease),
      select: { scanRequest: true, scanPrepared: true },
    });
  }

  savedListings(userId: string, urls: string[]) {
    return this.prisma.scrapedJob.findMany({
      where: { userId, isSearchResult: true, url: { in: urls } },
      select: { url: true, description: true },
    });
  }

  // Release this lease before the queue claims the validated request.
  async finishSearch(
    device: RunnerDevice,
    scanId: string,
    lease: string,
    result: ScanRequest | string,
  ) {
    const updated = await this.prisma.jobScraperConfig.updateMany({
      where: activeSearch(device, scanId, lease),
      data:
        typeof result === "string"
          ? { ...clearScan, scanStatus: "FAILED", scanError: result }
          : {
              scanRequest: result,
              scanPrepared: Prisma.DbNull,
              scanLeaseId: null,
              scanLeaseUntil: null,
              scanStep: "READING",
              scanStepCount: result.listings?.length ?? 0,
            },
    });
    return updated.count > 0;
  }

  prepared({ id, userId }: RunnerDevice, scanId: string, lease: string) {
    return this.prisma.jobScraperConfig.findFirst({
      where: {
        ...activeLease(userId, scanId, lease),
        scanDeviceId: id,
        scanStep: "ANALYZING",
        scanPrepared: { not: Prisma.DbNull },
      },
      select: { scanRequest: true, scanPrepared: true },
    });
  }
}
