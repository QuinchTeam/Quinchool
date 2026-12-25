import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ui = fileURLToPath(
  new URL("../src/shared/components/ui/", import.meta.url),
);
const controls = new Set([
  "button",
  "input",
  "textarea",
  "label",
  "select",
  "optgroup",
  "option",
  "datalist",
  "dialog",
  "hr",
  "details",
  "summary",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "caption",
]);

const primitives =
  /^(?:@base-ui|@radix-ui|radix-ui|@headlessui|@mui|@chakra-ui|react-day-picker|react-aria-components)(?:\/|$)/;

export const sharedUi = {
  meta: {
    type: "problem",
    messages: {
      use: "Use a shared control from @/shared/components/ui instead of <{{name}}>.",
      library: "Keep UI library {{source}} inside src/shared/components/ui.",
    },
  },
  create(context) {
    if (resolve(context.filename).startsWith(ui)) return {};

    function checkLibrary(node) {
      const source = node.source?.value;
      if (!source || node.importKind === "type" || node.exportKind === "type")
        return;
      if (source === "sonner") {
        if (node.specifiers?.every((spec) => spec.imported?.name === "toast"))
          return;
      } else if (!primitives.test(source)) return;
      context.report({ node, messageId: "library", data: { source } });
    }

    return {
      ImportDeclaration: checkLibrary,
      ExportNamedDeclaration: checkLibrary,
      ExportAllDeclaration: checkLibrary,
      JSXOpeningElement(node) {
        const name = node.name.name;
        if (controls.has(name))
          context.report({ node, messageId: "use", data: { name } });
      },
    };
  },
};
