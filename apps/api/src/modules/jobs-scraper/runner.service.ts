import {
  ConflictException,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Prisma } from "../../generated/prisma/client";
import { PrismaService } from "../../core/database/prisma/prisma.service";
import { scanRequestSchema, type ScanOptions } from "./jobs-scraper.contract";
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
          providers: { has: options.provider },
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

  async claim(header: string, providers: string[]) {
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
        OR: [{ scanLeaseUntil: null }, { scanLeaseUntil: { lte: now } }],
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
      },
    });
    if (!row) return null;
    const request = scanRequestSchema.parse(row.scanRequest);
    return {
      kind: "listing-facts",
      scanId: row.activeScanId,
      lease,
      provider: request.provider,
      deadline: row.scanDeadline,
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

  async submit(
    header: string,
    scanId: string,
    lease: string,
    evidence: unknown[],
  ) {
    const { id, userId } = await this.authenticate(header);
    const row = await this.prisma.jobScraperConfig.findFirst({
      where: { ...activeLease(userId, scanId, lease), scanDeviceId: id },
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
