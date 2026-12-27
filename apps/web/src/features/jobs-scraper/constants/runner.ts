import { API_BASE_URL } from "@/shared/utils/api-base-url";

export const localRunner = ["localhost", "127.0.0.1"].includes(
  new URL(API_BASE_URL).hostname,
);
export const pairingUrl = localRunner
  ? "http://127.0.0.1:43822"
  : "http://127.0.0.1:43821";
export const alertFolder = localRunner
  ? "~/.quinchool/local/job-alerts"
  : "~/.quinchool/job-alerts";
