import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import {
  domainLog,
  observeDomain,
  recordFailure,
  recordScan,
} from "@quinchool/observability/server";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  scanRequestSchema,
  type ScanRequest,
  type BoardSearchStats,
} from "./jobs-scraper.contract";
import { onlineSince, RunnerRepository } from "./runner.repository";
import {
  preparedTask,
  type AlertStats,
  type RunnerDevice,
} from "./runner.contract";
import { JobsScraperService } from "./jobs-scraper.service";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");

@Injectable()
export class RunnerService {
  constructor(
    private readonly repository: RunnerRepository,
    private readonly scans: JobsScraperService,
  ) {}

  // Only the local runner knows the verifier behind the approved challenge.
  pairing(userId: string, challenge: string) {
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    return this.repository.createPairing(userId, challenge, expiresAt);
  }

  async pair(verifier: string, name: string, providers: string[]) {
    const token = randomBytes(32).toString("hex");
    if (
      !(await this.repository.pair(
        digest(verifier),
        digest(token),
        name,
        providers,
      ))
    )
      throw new UnauthorizedException(
        "Connection approval expired. Start again.",
      );
    return { token };
  }

  async list(userId: string) {
    const devices = await this.repository.list(userId);
    return devices.map((device) => ({
      ...device,
      online: !!device.lastSeenAt && device.lastSeenAt > onlineSince(),
      lastSeenAt: device.lastSeenAt?.toISOString() ?? null,
    }));
  }

  revoke(userId: string, id: string) {
    return this.repository.revoke(userId, id);
  }

  async authenticate(token: string): Promise<RunnerDevice> {
    const device = await this.repository.authenticate(digest(token));
    if (!device) throw new UnauthorizedException("Runner revoked.");
    return device;
  }

  async claim(device: RunnerDevice, providers: string[], webSearch: boolean) {
    const lease = randomUUID();
    const row = await observeDomain("jobs-scraper.runner.claim", () =>
      this.repository.claim(device, providers, webSearch, lease),
    );
    if (!row?.activeScanId) return null;
    const prepared = preparedTask.parse(row.scanPrepared);
    recordScan(row.activeScanId, prepared.traceparent);
    const request = scanRequestSchema.parse(row.scanRequest);
    const task = {
      scanId: row.activeScanId,
      lease,
      deadline: row.scanDeadline,
      traceparent: prepared.traceparent,
    };
    if (row.scanStep === "SEARCHING") {
      domainLog("info", "jobs-scraper.search.claimed", {
        domain: "jobs-scraper",
        scanId: row.activeScanId,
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
    if (!("documents" in prepared))
      throw new Error("Missing prepared listings");
    domainLog("info", "jobs-scraper.extraction.claimed", {
      domain: "jobs-scraper",
      documentCount: prepared.documents.length,
    });
    return {
      ...task,
      kind: "listing-facts",
      provider: request.provider,
      documents: prepared.documents,
    };
  }

  async renew(
    device: RunnerDevice,
    scanId: string,
    lease: string,
    completed: number,
  ) {
    if (!(await this.repository.renew(device, scanId, lease, completed)))
      throw new ConflictException(
        "The lease expired or the scan was cancelled.",
      );
    recordScan(scanId);
    return { active: true };
  }

  async discover(
    device: RunnerDevice,
    scanId: string,
    lease: string,
    listings: { url: string; content: string }[] | null,
    stats: BoardSearchStats[],
    alertHtml: NonNullable<ScanRequest["alertHtml"]>,
    alertStats?: AlertStats,
  ) {
    const { userId } = device;
    const row = await observeDomain("jobs-scraper.discovery.check", () =>
      this.repository.search(device, scanId, lease),
    );
    if (!row) throw new ConflictException("Inactive search lease.");
    recordScan(scanId, preparedTask.parse(row.scanPrepared).traceparent);
    const request = scanRequestSchema.parse(row.scanRequest);
    if (request.discovery !== "codex" && request.discovery !== "automatic")
      throw new ConflictException("Unexpected discovery result.");
    const alertsOnly =
      request.discovery === "automatic" && !request.providers?.length;
    if (
      request.discovery === "automatic" &&
      (!alertsOnly || alertHtml.length)
    ) {
      request.alertHtml = alertHtml;
      listings ??= [];
    }
    if (listings && request.refresh) {
      // A refresh cannot introduce new jobs or mix evidence across users.
      const saved = await this.repository.savedListings(
        userId,
        request.targets?.map((target) => target.url) ?? [],
      );
      const previous = new Map(saved.map((job) => [job.url, job.description]));
      listings = listings
        .filter((job) => previous.has(job.url))
        .map((job) => {
          const lines = new Set(
            [job.content, previous.get(job.url) ?? ""].join("\n").split("\n"),
          );
          return {
            url: job.url,
            content: [...lines].join("\n").slice(0, 30_000),
          };
        });
    }
    const timedOutSources = stats
      .filter(
        (board) =>
          board.failed &&
          board.attempts.some(
            (a) => a.outcome === "timeout" || a.outcome === "deadline",
          ),
      )
      .map((board) => board.source);
    const result =
      listings === null
        ? alertsOnly
          ? "No recent HTML exports in ~/.quinchool/job-alerts. Select an agent or save a job alert first."
          : timedOutSources.length
            ? "The search ran out of time before it could return listings. Retry the scan or choose another agent."
            : "No agent completed the search. Check the runner, sign-in and usage limits."
        : {
            ...request,
            listings,
            timedOutSources,
            failedSources: alertsOnly
              ? []
              : stats.filter((s) => s.failed).map((s) => s.source),
          };
    const stored = await observeDomain(
      "jobs-scraper.discovery.store",
      () => this.repository.finishSearch(device, scanId, lease, result),
      {
        discovery: request.discovery,
        listingCount: listings?.length ?? 0,
        failedCount: stats.filter((board) => board.failed).length,
      },
    );
    if (!stored) throw new ConflictException("Inactive search lease.");
    if (
      alertStats &&
      (alertStats.inputCount || alertStats.failedCount || alertsOnly)
    ) {
      domainLog(
        alertStats.failedCount ||
          alertStats.invalidSnapshotCount ||
          !alertHtml.length
          ? "warn"
          : "info",
        "jobs-scraper.alerts.read",
        {
          domain: "jobs-scraper",
          inputCount: alertStats.inputCount,
          snapshotCount: alertStats.snapshotCount,
          invalidSnapshotCount: alertStats.invalidSnapshotCount,
          staleFileCount: alertStats.staleFileCount,
          overLimitCount: alertStats.overLimitCount,
          oversizeCount: alertStats.oversizeCount,
          failedCount: alertStats.failedCount,
          acceptedCount: alertHtml.length,
        },
      );
    }
    for (const {
      source,
      searches,
      returned,
      accepted,
      failed,
      enriched,
      enrichmentFailed,
      failedProviders,
      attempts,
    } of stats) {
      for (const attempt of attempts) {
        domainLog(
          attempt.outcome === "success" ? "info" : "warn",
          "jobs-scraper.discovery.attempt",
          {
            domain: "jobs-scraper",
            source,
            searchProvider: attempt.provider,
            searchPhase: attempt.phase,
            searchOutcome: attempt.outcome,
            durationMs: attempt.durationMs,
            targetCount: attempt.targetCount,
            searches: attempt.searches,
            returned: attempt.returned,
            accepted: attempt.accepted,
            duplicateCount: attempt.duplicateCount,
            postingLabelCount: attempt.postingLabelCount,
            postedDateCount: attempt.postedDateCount,
            createdDateCount: attempt.createdDateCount,
            updatedDateCount: attempt.updatedDateCount,
            anchoredAgeCount: attempt.anchoredAgeCount,
            unanchoredAgeCount: attempt.unanchoredAgeCount,
            noRecognizableDateCount: attempt.noRecognizableDateCount,
            invalidDateCount: attempt.invalidDateCount,
            offTargetIdCount: attempt.offTargetIdCount,
            skippedCount: attempt.skippedCount,
          },
        );
      }
      domainLog(
        failed || !accepted || enrichmentFailed ? "warn" : "info",
        "jobs-scraper.discovery.board",
        {
          domain: "jobs-scraper",
          scanId,
          source,
          searches,
          returned,
          accepted,
          enriched,
          enrichmentFailed: Number(enrichmentFailed),
          failedProviderCount: failedProviders.length,
          failed: Number(failed),
        },
      );
    }
    if (listings === null) {
      recordFailure(new Error("Runner search failed"), alertsOnly ? 422 : 502);
    } else {
      await this.scans.enqueue(userId, scanId);
    }
    return { accepted: true };
  }

  async submit(
    device: RunnerDevice,
    scanId: string,
    lease: string,
    evidence: unknown[],
  ) {
    const { id, userId } = device;
    const row = await observeDomain("jobs-scraper.runner.prepared", () =>
      this.repository.prepared(device, scanId, lease),
    );
    if (!row) throw new ConflictException("Inactive scan or lease.");
    const { traceparent, ...prepared } = preparedTask.parse(row.scanPrepared);
    if (!("documents" in prepared))
      throw new ConflictException("Unexpected discovery task.");
    recordScan(scanId, traceparent);
    const result = await this.scans.grade(
      scanRequestSchema.parse(row.scanRequest),
      prepared,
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
