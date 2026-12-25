import { appRouter } from "./app-router.mjs";
import { moduleConstraints } from "./module-constraints.mjs";
import { features } from "./features.mjs";
import { sharedUi } from "./shared-ui.mjs";

export default {
  meta: { name: "quinchool" },
  rules: {
    features,
    "module-constraints": moduleConstraints,
    "app-router": appRouter,
    "shared-ui": sharedUi,
  },
};
