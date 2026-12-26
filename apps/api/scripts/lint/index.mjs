import { boundaries } from "./rules/boundaries.mjs";
import { http } from "./rules/http.mjs";
import { bootstrap } from "./rules/bootstrap.mjs";
import { leases } from "./rules/leases.mjs";
import { telemetry } from "./rules/telemetry.mjs";

export default {
  meta: { name: "quinchool-api" },
  rules: { boundaries, http, bootstrap, leases, telemetry },
};
