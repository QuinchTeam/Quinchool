import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ui = fileURLToPath(
  new URL("../../../src/shared/components/ui/", import.meta.url),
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

// Keep primitive controls and third-party UI libraries behind the shared design system.
export const sharedUi = {
  meta: {
    type: "problem",
    messages: {
      use: "Use a shared control from @/shared/components/ui instead of <{{name}}>.",
      library: "Keep UI library {{source}} inside src/shared/components/ui.",
      icon: "Import each icon from @phosphor-icons/react/dist/ssr/<IconName>.",
    },
  },
  create(context) {
    const inUi = resolve(context.filename).startsWith(ui);

    function checkLibrary(node) {
      const source = node.source?.value;
      if (!source || node.importKind === "type" || node.exportKind === "type")
        return;
      // Import a single server-compatible icon so route bundles skip the complete icon set.
      if (/^@phosphor-icons\/react(?:\/|$)/.test(source)) {
        if (
          node.specifiers?.length &&
          node.specifiers.every(
            (spec) => spec.importKind === "type" || spec.exportKind === "type",
          )
        )
          return;
        if (!/^@phosphor-icons\/react\/dist\/ssr\/[A-Z]\w*$/.test(source))
          context.report({ node, messageId: "icon" });
        return;
      }
      if (inUi) return;
      // Features can trigger notifications, but shared UI owns the renderer.
      if (source === "sonner") {
        if (node.specifiers?.every((spec) => spec.imported?.name === "toast"))
          return;
      } else if (!primitives.test(source)) return;
      context.report({ node, messageId: "library", data: { source } });
    }

    return {
      ImportDeclaration: checkLibrary,
      ImportExpression: checkLibrary,
      ExportNamedDeclaration: checkLibrary,
      ExportAllDeclaration: checkLibrary,
      // Use shared controls so interaction states and accessibility stay consistent.
      JSXOpeningElement(node) {
        const name = node.name.name;
        if (!inUi && controls.has(name))
          context.report({ node, messageId: "use", data: { name } });
      },
    };
  },
};
