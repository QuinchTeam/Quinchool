import { appRouter } from "./rules/app-router.mjs";
import { moduleConstraints } from "./rules/module-constraints.mjs";
import { features } from "./rules/features.mjs";
import { sharedUi } from "./rules/shared-ui.mjs";

export default {
  meta: { name: "quinchool" },
  rules: {
    features,
    "module-constraints": moduleConstraints,
    "app-router": appRouter,
    "shared-ui": sharedUi,
  },
};
