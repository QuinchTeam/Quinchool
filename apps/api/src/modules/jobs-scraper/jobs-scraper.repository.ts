import { Injectable, UnprocessableEntityException } from "@nestjs/common";

import { PrismaService } from "../../core/database/prisma/prisma.service";
import { Prisma } from "../../generated/prisma/client";
import {
  DEFAULT_JOB_SCRAPER_CONFIG,
  getSourceJobId,
  type JobScraperConfig,
  storedJobScraperConfigSchema,
  JOB_SOURCES,
  type JobScraperState,
  type JobSourceIssue,
  type SavedJob,
  type ScannedJob,
  type ScanStatus,
  type ScanOptions,
  scanRequestSchema,
} from "./jobs-scraper.contract";

export const clearScan = {
  activeScanId: null,
  scanDeviceId: null,
  scanDeadline: null,
  scanRequest: Prisma.DbNull,
  scanPrepared: Prisma.DbNull,
  scanLeaseId: null,
  scanLeaseUntil: null,
};

export function activeLease(userId: string, scanId: string, lease: string) {
  const now = new Date();
  return {
    userId,
    activeScanId: scanId,
    scanStatus: "RUNNING",
    scanLeaseId: lease,
    scanDeadline: { gt: now },
    scanLeaseUntil: { gt: now },
  };
}

const STALE_AFTER_MS = 14 * 24 * 60 * 60 * 1000;
// Longer than the 5-minute AI call, so only a scan killed mid-run (e.g. by a deploy) times out.
const SCAN_TIMEOUT_MS = 10 * 60 * 1000;

function toScanStatus(config: {
  scanError: string | null;
  scanStartedAt: Date | null;
  scanStatus: string | null;
  scanStep: string | null;
  scanStepCount: number | null;
}): ScanStatus {
  const startedAt = config.scanStartedAt?.toISOString() ?? null;
  const progress = {
    step: (config.scanStep as ScanStatus["step"]) ?? null,
    stepCount: config.scanStepCount,
  };

  if (config.scanStatus === "RUNNING") {
    const timedOut =
      !config.scanStartedAt ||
      Date.now() - config.scanStartedAt.getTime() > SCAN_TIMEOUT_MS;

    return timedOut
      ? {
          status: "FAILED",
          error: "The scan was interrupted. Try again.",
          startedAt,
          ...progress,
        }
      : { status: "RUNNING", error: null, startedAt, ...progress };
  }

  return config.scanStatus === "FAILED"
    ? { status: "FAILED", error: config.scanError, startedAt, ...progress }
    : { status: "IDLE", error: null, startedAt, step: null, stepCount: null };
}

@Injectable()
export class JobsScraperRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getConfig(userId: string): Promise<JobScraperConfig> {
    return toJobScraperConfig(await this.upsertConfigRow(userId));
  }

  async saveConfig(
    userId: string,
    config: JobScraperConfig,
  ): Promise<JobScraperConfig> {
    const saved = await this.prisma.jobScraperConfig.upsert({
      where: { userId },
      create: { userId, ...toConfigData(config) },
      update: toConfigData(config),
    });

    return toJobScraperConfig(saved);
  }

  async getState(userId: string): Promise<JobScraperState> {
    let config = await this.upsertConfigRow(userId);
    if (
      config.scanDeadline &&
      config.scanDeadline <= new Date() &&
      config.activeScanId
    ) {
      await this.prisma.jobScraperConfig.updateMany({
        where: {
          userId,
          activeScanId: config.activeScanId,
          scanDeadline: { lte: new Date() },
        },
        data: {
          ...clearScan,
          scanStatus: "FAILED",
          scanError: "The scan timed out. Try again.",
        },
      });
      config = await this.upsertConfigRow(userId);
    }
    // Listings no scan has seen recently are most likely filled or taken down.
    const fresh = {
      userId,
      lastSeenAt: { gte: new Date(Date.now() - STALE_AFTER_MS) },
    };
    const [jobs, counts, newJobCount] = await Promise.all([
      // shortcut: the cap drops rejected jobs first; paginate when users outgrow it.
      this.prisma.scrapedJob.findMany({
        where: fresh,
        orderBy: [
          { classification: "asc" },
          { lastSeenAt: "desc" },
          { firstSeenAt: "desc" },
        ],
        take: 300,
        omit: { description: true },
      }),
      this.prisma.scrapedJob.groupBy({
        by: ["classification"],
        where: fresh,
        _count: { _all: true },
      }),
      config.lastScanId
        ? this.prisma.scrapedJob.count({
            where: { userId, firstSeenScanId: config.lastScanId },
          })
        : Promise.resolve(0),
    ]);
    const classificationCounts = { MATCH: 0, POTENTIAL: 0, REJECTED: 0 };

    for (const { classification, _count } of counts) {
      if (classification in classificationCounts) {
        classificationCounts[classification as SavedJob["classification"]] =
          _count._all;
      }
    }

    return {
      classificationCounts,
      config: toJobScraperConfig(config),
      jobs: jobs.map((job) => toSavedJob(job, config.lastScanId)),
      lastScannedAt: config.lastScannedAt?.toISOString() ?? null,
      newJobCount,
      savedJobCount: Object.values(classificationCounts).reduce(
        (total, count) => total + count,
        0,
      ),
      scan: { ...toScanStatus(config), id: config.activeScanId },
      sourceIssues: (
        config.scanSourceIssues as unknown as JobSourceIssue[]
      ).filter((issue) => JOB_SOURCES.includes(issue.source)),
    };
  }

  // Claims the scan slot atomically; false means a fresh scan is already running.
  async startScan(
    userId: string,
    scanId: string,
    config: JobScraperConfig,
    options: ScanOptions,
  ): Promise<boolean> {
    const started = new Date();
    const targets = options.refresh
      ? (
          await Promise.all(
            config.sources.map((source) =>
              this.prisma.scrapedJob.findMany({
                where: {
                  userId,
                  source,
                  isSearchResult: true,
                  classification: { in: ["MATCH", "POTENTIAL"] },
                  lastSeenAt: { gte: new Date(Date.now() - STALE_AFTER_MS) },
                },
                select: { url: true, title: true, source: true },
                orderBy: [{ lastSeenAt: "asc" }, { id: "asc" }],
                take: 8,
              }),
            ),
          )
        ).flat()
      : undefined;
    if (targets && !targets.length)
      throw new UnprocessableEntityException(
        "No saved search results on the selected boards to refresh.",
      );
    const request = {
      ...options,
      ...(targets && { targets }),
      config: targets
        ? {
            ...config,
            sources: config.sources.filter((source) =>
              targets.some((t) => t.source === source),
            ),
          }
        : config,
      scanId,
      scannedAt: started.toISOString(),
    };
    const { count } = await this.prisma.jobScraperConfig.updateMany({
      where: {
        userId,
        OR: [
          { scanStatus: { not: "RUNNING" } },
          { scanStatus: null },
          { scanStartedAt: { lt: new Date(Date.now() - SCAN_TIMEOUT_MS) } },
        ],
      },
      data: {
        ...clearScan,
        activeScanId: scanId,
        scanDeadline: new Date(started.getTime() + SCAN_TIMEOUT_MS),
        scanRequest: request,
        scanDeviceId:
          options.mode === "agentic" || options.discovery === "codex"
            ? options.deviceId
            : null,
        scanPrepared:
          options.discovery === "codex"
            ? { kind: "web-search" }
            : Prisma.DbNull,
        scanStatus: "RUNNING",
        scanStartedAt: started,
        scanError: null,
        scanStep: options.discovery === "codex" ? "SEARCHING" : null,
        scanStepCount: null,
      },
    });

    return count > 0;
  }

  async claimHosted(scanId: string, lease: string) {
    const now = new Date();
    const rows = await this.prisma.jobScraperConfig.updateManyAndReturn({
      where: {
        activeScanId: scanId,
        scanStatus: "RUNNING",
        scanDeadline: { gt: now },
        scanLeaseId: null,
        scanPrepared: { equals: Prisma.DbNull },
      },
      data: {
        scanLeaseId: lease,
        scanLeaseUntil: new Date(now.getTime() + 330_000),
        scanStep: "SEARCHING",
      },
      select: { userId: true, scanRequest: true },
    });
    const row = rows[0];
    if (!row) return null;
    const request = scanRequestSchema.safeParse(row.scanRequest);
    if (!request.success || request.data.scanId !== scanId) {
      await this.failScan(
        row.userId,
        scanId,
        "Invalid saved scan request.",
        lease,
      );
      return null;
    }
    return { userId: row.userId, request: request.data };
  }

  async prepareRunner(
    userId: string,
    scanId: string,
    lease: string,
    prepared: unknown,
  ) {
    await this.prisma.jobScraperConfig.updateMany({
      where: activeLease(userId, scanId, lease),
      data: {
        scanPrepared: prepared as Prisma.InputJsonValue,
        scanLeaseId: null,
        scanLeaseUntil: null,
        scanStep: "ANALYZING",
      },
    });
  }

  async setScanStep(
    userId: string,
    scanId: string,
    lease: string,
    step: string,
    count: number | null,
  ) {
    const updated = await this.prisma.jobScraperConfig.updateMany({
      where: activeLease(userId, scanId, lease),
      data: { scanStep: step, scanStepCount: count },
    });
    if (!updated.count) throw new Error("Scan cancelled or expired");
  }

  async failScan(
    userId: string,
    scanId: string,
    message: string,
    lease?: string,
  ) {
    await this.prisma.jobScraperConfig.updateMany({
      where: {
        userId,
        activeScanId: scanId,
        scanStatus: "RUNNING",
        scanLeaseId: lease ?? null,
      },
      data: { ...clearScan, scanStatus: "FAILED", scanError: message },
    });
  }

  async cancel(userId: string, scanId: string) {
    await this.prisma.jobScraperConfig.updateMany({
      where: { userId, activeScanId: scanId, scanStatus: "RUNNING" },
      data: {
        ...clearScan,
        scanStatus: null,
        scanError: null,
        scanStep: null,
        scanStepCount: null,
      },
    });
  }

  // Keep manual classifications from being overwritten by future scans.
  async updateClassification(
    userId: string,
    jobId: string,
    classification: SavedJob["classification"],
  ): Promise<boolean> {
    const { count } = await this.prisma.scrapedJob.updateMany({
      where: { id: jobId, userId },
      data: { classification, isManualClassification: true },
    });

    return count > 0;
  }

  async persistScan(
    userId: string,
    scanId: string,
    scannedAt: Date,
    jobs: ScannedJob[],
    sourceIssues: JobSourceIssue[],
    lease: string,
    deviceId?: string,
    isSearchResult = false,
  ): Promise<boolean> {
    return this.prisma.$transaction(
      async (transaction) => {
        // Acquire the slot before writing listings. A duplicate or expired delivery writes nothing.
        const claimed = await transaction.jobScraperConfig.updateMany({
          where: {
            ...activeLease(userId, scanId, lease),
            ...(deviceId ? { scanDeviceId: deviceId } : {}),
          },
          data: { ...clearScan, scanStatus: null },
        });
        if (!claimed.count) return false;
        for (const job of jobs) {
          const sourceJobId = getSourceJobId(job.url, job.source);
          const existing = await transaction.scrapedJob.findUnique({
            where: {
              userId_source_sourceJobId: {
                userId,
                source: job.source,
                sourceJobId,
              },
            },
            select: {
              isManualClassification: true,
              isSearchResult: true,
              company: true,
              level: true,
              country: true,
              location: true,
              workMode: true,
              postedDate: true,
              postedText: true,
              matchedSkills: true,
              description: true,
            },
          });
          const commonData = {
            isSearchResult,
            employmentType: job.employmentType ?? undefined,
            listingUpdatedDate: job.listingUpdatedDate
              ? new Date(job.listingUpdatedDate + "T00:00:00Z")
              : undefined,
            url: job.url,
            title: job.title,
            company: job.company,
            location: job.location,
            country: job.country,
            workMode: job.workMode,
            level: job.level,
            postedDate: job.postedDate
              ? new Date(`${job.postedDate}T00:00:00Z`)
              : null,
            // undefined keeps an earlier exact time once the label coarsens to "1d ago".
            postedAt: job.postedAt ? new Date(job.postedAt) : undefined,
            postedText: job.postedText,
            summary: job.summary,
            description: job.description,
            matchedSkills: job.matchedSkills,
            reviewReasons: job.reviewReasons,
            lastSeenAt: scannedAt,
            lastSeenScanId: scanId,
          };

          // A later search can return only the headline for a previously rich result.
          if (isSearchResult && existing?.isSearchResult) {
            for (const key of [
              "company",
              "country",
              "location",
              "level",
            ] as const) {
              if (commonData[key] === "Unknown")
                commonData[key] = existing[key];
            }
            if (commonData.workMode === "Unclear")
              commonData.workMode = existing.workMode as ScannedJob["workMode"];
            commonData.postedDate ??= existing.postedDate;
            commonData.postedText ??= existing.postedText;
            commonData.matchedSkills = [
              ...new Set([...job.matchedSkills, ...existing.matchedSkills]),
            ];
            if (existing.description.length > commonData.description.length)
              commonData.description = existing.description;
          }
          await transaction.scrapedJob.upsert({
            where: {
              userId_source_sourceJobId: {
                userId,
                source: job.source,
                sourceJobId,
              },
            },
            create: {
              userId,
              source: job.source,
              sourceJobId,
              classification: job.classification,
              ...commonData,
              firstSeenAt: scannedAt,
              firstSeenScanId: scanId,
            },
            // Only a full listing may replace a full listing.
            update:
              isSearchResult && existing && !existing.isSearchResult
                ? { lastSeenAt: scannedAt, lastSeenScanId: scanId }
                : existing?.isManualClassification
                  ? commonData
                  : { ...commonData, classification: job.classification },
          });
        }

        const scanData = {
          lastScannedAt: scannedAt,
          lastScanId: scanId,
          scanStatus: null,
          scanError: null,
          scanStep: null,
          scanStepCount: null,
          scanSourceIssues: sourceIssues as unknown as Prisma.InputJsonValue,
        };

        await transaction.jobScraperConfig.update({
          where: { userId },
          data: scanData,
        });
        return true;
      },
      { timeout: 30_000 },
    );
  }

  // Upsert on read so a new account has a config before its first save.
  private upsertConfigRow(userId: string) {
    return this.prisma.jobScraperConfig.upsert({
      where: { userId },
      create: { userId, ...toConfigData(DEFAULT_JOB_SCRAPER_CONFIG) },
      update: {},
    });
  }
}

function toConfigData(config: JobScraperConfig) {
  return {
    roles: config.roles,
    includedLevels: config.includedLevels,
    requiredTechnologies: config.requiredTechnologies,
    excludedLevels: config.excludedLevels,
    excludedTechnologies: config.excludedTechnologies,
    sources: config.sources,
    timeRange: config.timeRange,
    customStartDate: config.customStartDate
      ? new Date(`${config.customStartDate}T00:00:00Z`)
      : null,
    customEndDate: config.customEndDate
      ? new Date(`${config.customEndDate}T00:00:00Z`)
      : null,
    worldwideWorkModes: config.worldwideWorkModes,
    philippinesWorkModes: config.philippinesWorkModes,
  };
}

function toJobScraperConfig(config: {
  customEndDate: Date | null;
  customStartDate: Date | null;
  excludedLevels: string[];
  excludedTechnologies: string[];
  includedLevels: string[];
  philippinesWorkModes: string[];
  requiredTechnologies: string[];
  roles: string[];
  sources: string[];
  timeRange: string;
  worldwideWorkModes: string[];
}): JobScraperConfig {
  return storedJobScraperConfigSchema.parse({
    roles: config.roles,
    includedLevels: config.includedLevels,
    requiredTechnologies: config.requiredTechnologies,
    excludedLevels: config.excludedLevels,
    excludedTechnologies: config.excludedTechnologies,
    sources: config.sources,
    timeRange: config.timeRange,
    customStartDate: config.customStartDate?.toISOString().slice(0, 10) ?? null,
    customEndDate: config.customEndDate?.toISOString().slice(0, 10) ?? null,
    worldwideWorkModes: config.worldwideWorkModes,
    philippinesWorkModes: config.philippinesWorkModes,
  });
}

function toSavedJob(
  job: {
    classification: string;
    company: string;
    country: string;
    firstSeenAt: Date;
    firstSeenScanId: string;
    id: string;
    isManualClassification: boolean;
    isSearchResult: boolean;
    employmentType: string | null;
    listingUpdatedDate: Date | null;
    lastSeenAt: Date;
    level: string;
    location: string;
    matchedSkills: string[];
    postedAt: Date | null;
    postedDate: Date | null;
    postedText: string | null;
    reviewReasons: string[];
    source: string;
    sourceJobId: string;
    summary: string;
    title: string;
    url: string;
    workMode: string;
  },
  lastScanId: string | null,
): SavedJob {
  return {
    classification: job.classification as SavedJob["classification"],
    company: job.company,
    country: job.country,
    firstSeenAt: job.firstSeenAt.toISOString(),
    id: job.id,
    isManualClassification: job.isManualClassification,
    isSearchResult: job.isSearchResult,
    employmentType: job.employmentType,
    listingUpdatedDate:
      job.listingUpdatedDate?.toISOString().slice(0, 10) ?? null,
    isNew: job.firstSeenScanId === lastScanId,
    lastSeenAt: job.lastSeenAt.toISOString(),
    level: job.level,
    location: job.location,
    matchedSkills: job.matchedSkills,
    postedAt: job.postedAt?.toISOString() ?? null,
    postedDate: job.postedDate?.toISOString().slice(0, 10) ?? null,
    postedText: job.postedText,
    reviewReasons: job.reviewReasons,
    source: job.source,
    sourceJobId: job.sourceJobId,
    summary: job.summary,
    title: job.title,
    url: job.url,
    workMode: job.workMode as SavedJob["workMode"],
  };
}
