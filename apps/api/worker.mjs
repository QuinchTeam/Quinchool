import {
  captureBrowserError,
  instrumentWorker,
} from "@quinchool/observability/worker";
import { handleAsNodeRequest } from "cloudflare:node";
import { env } from "cloudflare:workers";
import { Readable } from "node:stream";

// Bundle the compiled Nest modules so decorator metadata survives Wrangler.
import { bootstrap } from "./dist/worker/bootstrap.js";
import { withDatabase } from "./dist/worker/core/database/prisma/prisma.module.js";
import {
  bindScanQueue,
  JobsScraperService,
} from "./dist/worker/modules/jobs-scraper/jobs-scraper.service.js";
import { useStorage } from "./dist/worker/shared/clients/storage/storage-client.js";
import { bindBrowserErrors } from "./dist/worker/modules/observability/observability.service.js";

bindScanQueue(env.SCANS);
bindBrowserErrors(captureBrowserError);
useStorage({
  async putObject(key, bytes, contentType) {
    await env.UPLOADS.put(key, bytes, { httpMetadata: { contentType } });
  },
  async getObject(key) {
    const object = await env.UPLOADS.get(key);
    return (
      object && {
        body: Readable.fromWeb(object.body),
        contentType:
          object.httpMetadata?.contentType ?? "application/octet-stream",
      }
    );
  },
  async deleteObject(key) {
    await env.UPLOADS.delete(key);
  },
});

const app = bootstrap(env);

export default instrumentWorker("api", {
  async fetch(request) {
    await app;
    return withDatabase(() => handleAsNodeRequest(3001, request));
  },
  async queue({ scanId }) {
    const scans = (await app).get(JobsScraperService);
    await withDatabase(() => scans.consume(scanId));
  },
});
