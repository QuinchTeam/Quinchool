import { hookFiles } from "./rules/hook-files.mjs";
import { appRouter } from "./rules/app-router.mjs";
import { moduleConstraints } from "./rules/module-constraints.mjs";
import { features } from "./rules/features.mjs";
import { serverState } from "./rules/server-state.mjs";
import { sharedUi } from "./rules/shared-ui.mjs";

export default {
  meta: { name: "quinchool" },
  rules: {
    features,
    "hook-files": hookFiles,
    "server-state": serverState,
    "module-constraints": moduleConstraints,
    "app-router": appRouter,
    "shared-ui": sharedUi,
  },
};
