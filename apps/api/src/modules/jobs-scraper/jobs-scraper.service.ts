import { HttpException, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import {
  observeRequest,
  recordFailure,
  traceparent,
} from "@quinchool/observability/server";

import {
  callAiService,
  streamAiService,
} from "../../shared/clients/ai/ai-client";
import { AiServiceError } from "../../shared/clients/ai/ai-client.errors";
import {
  type JobScraperConfig,
  type ScanOptions,
  type ScanRequest,
  type ScanResult,
} from "./jobs-scraper.contract";
import { JobsScraperRepository } from "./jobs-scraper.repository";

// Set once by the Worker entry point. Local Nest has no queue binding.
export interface ScanQueue {
  send(body: { scanId: string; traceparent?: string }): Promise<void>;
}

let queue: ScanQueue | undefined;

export function bindScanQueue(binding: ScanQueue) {
  queue = binding;
}

@Injectable()
export class JobsScraperService {
  constructor(private readonly repository: JobsScraperRepository) {}

  async start(userId: string, config: JobScraperConfig, options: ScanOptions) {
    const scanId = randomUUID();
    if (!(await this.repository.startScan(userId, scanId, config, options)))
      return;
    if (options.discovery !== "codex" && options.discovery !== "automatic")
      await this.enqueue(userId, scanId);
  }

  async enqueue(userId: string, scanId: string) {
    if (!queue) {
      if (process.env.QUINCHOOL_WORKER === "1") {
        recordFailure(new Error("Scan queue unavailable"));
        await this.repository.failScan(
          userId,
          scanId,
          "The scan queue is not configured.",
        );
        return;
      }
      void observeRequest(
        {
          name: "jobs-scraper.consume",
          service: "api",
          queue: true,
          scanId,
          parent: traceparent(),
        },
        () => this.consume(scanId),
      ).catch(() => {});
      return;
    }
    try {
      await queue.send({ scanId, traceparent: traceparent() });
    } catch (error) {
      recordFailure(error);
      await this.repository.failScan(
        userId,
        scanId,
        "Could not enqueue the scan.",
      );
    }
  }

  async consume(scanId: string): Promise<void> {
    const lease = randomUUID();
    const claim = await this.repository.claimHosted(scanId, lease);
    if (!claim) return;
    const { userId, request } = claim;
    const progress = (step: string, count: number | null) =>
      this.repository.setScanStep(userId, scanId, lease, step, count);
    try {
      if (request.mode === "agentic") {
        const prepared = await streamAiService<{ documents: unknown[] }>(
          "/jobs-scraper/tasks",
          request,
          "Could not prepare listings for the runner.",
          progress,
        );
        if (prepared.documents.length) {
          await this.repository.prepareRunner(userId, scanId, lease, prepared);
          return;
        }
        const empty = await this.grade(request, prepared, []);
        await this.save(userId, scanId, lease, empty);
        return;
      }
      const result = await this.scan(request, progress);
      await progress("SAVING", result.jobs.length);
      await this.save(userId, scanId, lease, result);
    } catch (error) {
      recordFailure(
        error,
        error instanceof HttpException ? error.getStatus() : undefined,
      );
      const message =
        error instanceof HttpException || error instanceof AiServiceError
          ? error.message
          : "The job scan failed.";
      await this.repository.failScan(userId, scanId, message, lease);
    }
  }

  grade(request: unknown, prepared: unknown, evidence: unknown[]) {
    return callAiService<ScanResult>(
      "/jobs-scraper/results",
      { request, prepared, evidence },
      "Could not validate agent evidence.",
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
    return this.repository.persistScan(
      userId,
      scanId,
      new Date(result.scannedAt),
      result.jobs,
      result.sourceIssues ?? [],
      lease,
      deviceId,
      result.searchResults,
    );
  }

  // The API and AI share this identifier even when the stream fails.
  async scan(
    request: ScanRequest,
    onStep: (step: string, count: number | null) => Promise<void>,
  ): Promise<ScanResult> {
    const scanId = request.scanId ?? randomUUID();

    try {
      return await streamAiService<ScanResult>(
        "/jobs-scraper/scan",
        {
          ...request,
          scanId,
        },
        "The job scan failed.",
        onStep,
      );
    } catch (error) {
      const failure =
        error instanceof AiServiceError
          ? {
              code: `AI_${error.code.toUpperCase()}`,
              message: error.message,
              status: error.status,
            }
          : {
              code: "AI_SERVICE_UNREACHABLE",
              message: "The AI service is unreachable.",
              status: 503,
            };

      throw new HttpException(
        {
          code: failure.code,
          message: failure.message,
          meta: { scanId },
        },
        failure.status,
      );
    }
  }
}
