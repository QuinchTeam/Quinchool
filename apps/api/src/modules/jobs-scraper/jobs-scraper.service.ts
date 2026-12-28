import {
  HttpException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import {
  domainLog,
  observeDomain,
  observeRequest,
  recordFailure,
  recordScan,
  traceparent,
} from "@quinchool/observability/server";

import {
  callAiService,
  streamAiService,
} from "../../shared/clients/ai/ai-client";
import {
  AiServiceError,
  AiStreamInterruptedError,
} from "../../shared/clients/ai/ai-client.errors";
import {
  type ClassificationUpdate,
  type JobScraperConfig,
  type ScanOptions,
  type ScanResult,
} from "./jobs-scraper.contract";
import { JobsScraperRepository } from "./jobs-scraper.repository";
import { preparedListings, RUNNER_DOCUMENT_LIMIT } from "./runner.contract";
import { RunnerRepository } from "./runner.repository";

// Set once by the Worker entry point. Local Nest has no queue binding.
export interface ScanQueue {
  send(body: { scanId: string; traceparent?: string }): Promise<void>;
}

let queue: ScanQueue | undefined;

export function bindScanQueue(binding: ScanQueue) {
  queue = binding;
}

class InactiveScanError extends Error {
  readonly status = 499;
}

@Injectable()
export class JobsScraperService {
  constructor(
    private readonly repository: JobsScraperRepository,
    private readonly runners: RunnerRepository,
  ) {}

  getState(userId: string) {
    return this.repository.getState(userId);
  }

  getScanStatus(userId: string) {
    return this.repository.getScanStatus(userId);
  }

  async getJobDetails(userId: string, id: string) {
    const details = await this.repository.getJobDetails(userId, id);
    if (!details)
      throw new NotFoundException({
        code: "JOB_NOT_FOUND",
        message: "Job not found",
      });
    return details;
  }

  async saveConfig(userId: string, config: JobScraperConfig) {
    await this.repository.saveConfig(userId, config);
    return this.repository.getState(userId);
  }

  async updateClassification(
    userId: string,
    id: string,
    update: ClassificationUpdate,
  ) {
    if (
      !(await this.repository.updateClassification(
        userId,
        id,
        update.classification,
      ))
    ) {
      throw new NotFoundException({
        code: "JOB_NOT_FOUND",
        message: "Job not found",
      });
    }
    return this.repository.getState(userId);
  }

  async cancel(userId: string, scanId: string) {
    if (await this.repository.cancel(userId, scanId)) {
      recordScan(scanId);
      domainLog("info", "jobs-scraper.cancelled", { domain: "jobs-scraper" });
    }
    return this.repository.getState(userId);
  }

  async start(userId: string, options: ScanOptions) {
    const config = await this.repository.getConfig(userId);
    const search =
      options.discovery === "codex" || options.discovery === "automatic";
    if (options.mode === "agentic" || search) {
      await this.runners.requireOnline(userId, options);
    }
    const scanId = randomUUID();
    // A second click while a scan runs just returns the running state.
    const created = await observeDomain(
      "jobs-scraper.start",
      async () => {
        const accepted = await this.repository.startScan(
          userId,
          scanId,
          config,
          options,
          traceparent(),
        );
        if (accepted) recordScan(scanId);
        return accepted;
      },
      {
        mode: options.mode,
        discovery: options.discovery,
        listingCount: options.listings.length,
      },
    );
    if (!created) {
      const state = await this.repository.getState(userId);
      if (state.scan.id) recordScan(state.scan.id);
      domainLog("info", "jobs-scraper.already-running", {
        domain: "jobs-scraper",
      });
      return state;
    }
    if (search) {
      domainLog("info", "jobs-scraper.search.waiting", {
        domain: "jobs-scraper",
        discovery: options.discovery,
      });
    } else {
      await this.enqueue(userId, scanId);
    }
    return this.repository.getState(userId);
  }

  async enqueue(userId: string, scanId: string) {
    try {
      await observeDomain("jobs-scraper.enqueue", async () => {
        const parent = traceparent();
        if (queue) return queue.send({ scanId, traceparent: parent });
        if (process.env.QUINCHOOL_WORKER === "1")
          throw new Error("Scan queue unavailable");
        void observeRequest(
          {
            name: "jobs-scraper.consume",
            service: "api",
            queue: true,
            scanId,
            parent,
          },
          () => this.consume(scanId),
        ).catch(() => {});
      });
    } catch (error) {
      recordFailure(error);
      await this.repository.failScan(
        userId,
        scanId,
        queue
          ? "Could not enqueue the scan."
          : "The scan queue is not configured.",
      );
    }
  }

  async consume(scanId: string): Promise<void> {
    const lease = randomUUID();
    const claim = await observeDomain("jobs-scraper.claim", () =>
      this.repository.claimHosted(scanId, lease),
    );
    if (!claim) {
      domainLog("info", "jobs-scraper.delivery.skipped", {
        domain: "jobs-scraper",
      });
      return;
    }
    const { userId, request } = claim;
    if (!request) {
      recordFailure(new Error("Invalid saved scan request"));
      await this.repository.failScan(
        userId,
        scanId,
        "Invalid saved scan request.",
        lease,
      );
      return;
    }
    const reported = new Set<string>();
    const progress = async (step: string, count: number | null) => {
      if (
        !["SEARCHING", "READING", "ANALYZING", "SAVING"].includes(step) ||
        !(count === null || (Number.isSafeInteger(count) && count >= 0))
      ) {
        throw new AiServiceError({
          code: "provider_error",
          message: "Invalid scan progress.",
          status: 502,
        });
      }
      if (
        !(await this.repository.setScanStep(userId, scanId, lease, step, count))
      ) {
        throw new InactiveScanError();
      }
      if (!reported.has(step)) {
        reported.add(step);
        domainLog("info", "jobs-scraper.progress", {
          domain: "jobs-scraper",
          step,
          documentCount: count ?? 0,
        });
      }
    };
    try {
      let result: ScanResult;
      let checkpoint: ScanResult | undefined;
      if (request.mode === "agentic") {
        const payload = await streamAiService<unknown>(
          "/jobs-scraper/tasks",
          request,
          "Could not prepare listings for the runner.",
          progress,
        );
        const prepared = preparedListings.parse(payload);
        if (prepared.documents.length > RUNNER_DOCUMENT_LIMIT) {
          domainLog("warn", "jobs-scraper.extraction.limit", {
            domain: "jobs-scraper",
            documentCount: prepared.documents.length,
          });
          throw new UnprocessableEntityException(
            "The runner accepts up to " +
              RUNNER_DOCUMENT_LIMIT +
              " listings. Narrow the search or use rule-based extraction.",
          );
        }
        if (prepared.documents.length) {
          const ready = await observeDomain(
            "jobs-scraper.prepare-runner",
            () => {
              const parent = traceparent();
              return this.repository.prepareRunner(userId, scanId, lease, {
                ...prepared,
                ...(parent && { traceparent: parent }),
              });
            },
            { documentCount: prepared.documents.length },
          );
          if (!ready) throw new InactiveScanError();
          domainLog("info", "jobs-scraper.extraction.waiting", {
            domain: "jobs-scraper",
            documentCount: prepared.documents.length,
          });
          return;
        }
        result = await this.grade(request, prepared, []);
      } else {
        const searchBoards =
          request.discovery === "automatic" &&
          !!request.providers?.length &&
          !request.refresh;
        const retryListings = searchBoards
          ? await this.repository.undatedLeads(userId)
          : undefined;
        const includeCheckpoint = searchBoards && request.mode === "rule-based";
        // The API and AI share this identifier even when the stream fails.
        result = await streamAiService<ScanResult>(
          "/jobs-scraper/scan",
          { ...request, scanId, retryListings, includeCheckpoint },
          "The job scan failed.",
          progress,
          (snapshot) => {
            if (
              includeCheckpoint &&
              snapshot?.scanId === scanId &&
              snapshot.searchResults &&
              Number.isFinite(Date.parse(snapshot.scannedAt)) &&
              Array.isArray(snapshot.sourceIssues) &&
              snapshot.sourceIssues.length &&
              Array.isArray(snapshot.jobs) &&
              snapshot.jobs.length
            )
              checkpoint = snapshot;
          },
        ).catch((error: unknown) => {
          if (!(error instanceof AiStreamInterruptedError) || !checkpoint)
            throw error;
          return checkpoint;
        });
      }
      await progress("SAVING", result.jobs.length);
      if (!(await this.save(userId, scanId, lease, result)))
        throw new InactiveScanError();
      if (result === checkpoint)
        domainLog("warn", "jobs-scraper.stream.recovered", {
          domain: "jobs-scraper",
          acceptedCount: result.jobs.length,
        });
    } catch (error) {
      if (error instanceof InactiveScanError) {
        recordFailure(error, 499);
        return;
      }
      const message =
        error instanceof HttpException || error instanceof AiServiceError
          ? error.message
          : "The job scan failed.";
      const failed = await this.repository.failScan(
        userId,
        scanId,
        message,
        lease,
      );
      recordFailure(error, failed ? undefined : 499);
    }
  }

  grade(request: unknown, prepared: unknown, evidence: unknown[]) {
    return observeDomain(
      "jobs-scraper.grade",
      () =>
        callAiService<ScanResult>(
          "/jobs-scraper/results",
          { request, prepared, evidence },
          "Could not validate agent evidence.",
        ),
      { evidenceCount: evidence.length },
    );
  }

  save(
    userId: string,
    scanId: string,
    lease: string,
    result: ScanResult,
    deviceId?: string,
  ) {
    if (result.scanId !== scanId) throw new Error("Mismatched scan result");
    return observeDomain(
      "jobs-scraper.persist",
      async () => {
        const saved = await this.repository.persistScan(
          userId,
          scanId,
          new Date(result.scannedAt),
          result.jobs,
          result.sourceIssues ?? [],
          lease,
          deviceId,
          result.searchResults,
          result.expiredPostings,
        );
        if (saved === null) {
          domainLog("info", "jobs-scraper.write.skipped", {
            domain: "jobs-scraper",
          });
          return false;
        }
        domainLog("info", "jobs-scraper.persistence.completed", {
          domain: "jobs-scraper",
          scanId,
          acceptedCount: saved.savedCount,
          skippedCount: result.jobs.length - saved.savedCount,
          missingDateCount: saved.missingDateCount,
          recoveredDateCount: saved.recoveredDateCount,
          outsideWindowCount: saved.outsideWindowCount,
          unknownLocationCount: saved.unknownLocationCount,
          unsupportedSourceCount: saved.unsupportedSourceCount,
          missingTitleCount: saved.missingTitleCount,
          invalidLinkCount: saved.invalidLinkCount,
        });
        return true;
      },
      {
        listingCount: result.jobs.length,
        documentCount: result.documentCount,
        sourceIssueCount: result.sourceIssues?.length ?? 0,
      },
    );
  }
}
