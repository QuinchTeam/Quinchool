import { appRouter } from "./app-router.mjs";
import { sharedUi } from "./shared-ui.mjs";

export default {
  meta: { name: "quinchool" },
  rules: { "app-router": appRouter, "shared-ui": sharedUi },
};
