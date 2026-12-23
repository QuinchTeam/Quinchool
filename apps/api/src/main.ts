import { telemetrySdk } from "./core/observability/instrumentation";
import { bootstrap } from "./bootstrap";
import * as storage from "./shared/clients/storage/s3";
import { useStorage } from "./shared/clients/storage/storage-client";

useStorage(storage);
void bootstrap(true);
if (telemetrySdk) {
  process.once("SIGTERM", () => void telemetrySdk.shutdown());
  process.once("SIGINT", () => void telemetrySdk.shutdown());
}
