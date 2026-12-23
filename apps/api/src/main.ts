import { telemetrySdk } from "./core/observability/instrumentation";
import { bootstrap } from "./bootstrap";
import * as storage from "./shared/clients/storage/s3";
import { useStorage } from "./shared/clients/storage/storage-client";

useStorage(storage);
void bootstrap(true);
if (telemetrySdk) {
  const shutdown = () => void telemetrySdk?.shutdown();
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}
