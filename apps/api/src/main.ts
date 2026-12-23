import { bootstrap } from "./bootstrap";
import * as storage from "./shared/clients/storage/s3";
import { useStorage } from "./shared/clients/storage/storage-client";

useStorage(storage);
void bootstrap(true);
