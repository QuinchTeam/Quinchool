import handler from "vinext/server/fetch-handler";
import { instrumentWorker } from "@quinchool/observability/worker";

export default instrumentWorker("web", handler);
