import { appRouter } from "./app-router.mjs";
import { features } from "./features.mjs";
import { sharedUi } from "./shared-ui.mjs";

export default {
  meta: { name: "quinchool" },
  rules: { features, "app-router": appRouter, "shared-ui": sharedUi },
};
