import { fileURLToPath } from "node:url";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";
import plugin from "../../lint/index.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

function example(code, messageId, path = "features/example.tsx") {
  const filename = fileURLToPath(
    new URL("../../../src/" + path, import.meta.url),
  );
  return messageId
    ? { filename, code, errors: [{ messageId }] }
    : { filename, code };
}

new RuleTester().run("quinchool/shared-ui", plugin.rules["shared-ui"], {
  valid: [
    example("<input />", null, "shared/components/ui/input.tsx"),
    example(
      'import { Button } from "@/shared/components/ui/button"; <Button />',
    ),
    example(
      'import { Input as Field } from "@/shared/components/ui/input"; <Field />',
    ),
    example(
      'import { ColorInput } from "@/shared/components/ui/input"; <ColorInput />',
    ),
    example('import { toast } from "sonner"; toast.success("Saved")'),
    example('import Link from "next/link"; <Link href="/" />'),
    example(
      "<form onSubmit={submit}><fieldset><legend>Name</legend></fieldset></form>",
    ),
    example('<section><h2>Summary</h2><div role="status" /></section>'),
    example('import Chart from "chart-library"; <Chart />'),
    example(
      'import { Button } from "@base-ui/react/button"',
      null,
      "shared/components/ui/button.tsx",
    ),
    example('import type { Props } from "@base-ui/react/button"'),
    example('import type { Icon } from "@phosphor-icons/react/lib"'),
    example('import { type Icon } from "@phosphor-icons/react/lib"'),
    example('import { PlusIcon } from "@phosphor-icons/react/dist/ssr/Plus"'),
  ],
  invalid: [
    example("<button />", "use", "app/global-error.tsx"),
    example("<input />", "use", "shared/components/search.tsx"),
    example('<input type="range" />', "use"),
    example("<textarea />", "use", "shared/hooks/editor.tsx"),
    example("<select />", "use"),
    example("<label />", "use"),
    example("<table />", "use"),
    example("<dialog />", "use"),
    example('import { Toaster } from "sonner"', "library"),
    example('import { Button as B } from "@base-ui/react/button"', "library"),
    example('export { Dialog } from "@radix-ui/react-dialog"', "library"),
    example('export * from "react-day-picker"', "library"),
    example('import { PlusIcon } from "@phosphor-icons/react"', "icon"),
    example('export * from "@phosphor-icons/react/dist/ssr"', "icon"),
    example('import("@phosphor-icons/react/dist/ssr/index")', "icon"),
    example(
      'import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus"',
      "icon",
      "shared/components/ui/button.tsx",
    ),
  ],
});
