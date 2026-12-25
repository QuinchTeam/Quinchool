const exemptions = [
  /^(?:[*!]\s*)?(?:copyright\b|SPDX-|@license\b|@preserve\b)/i,
  /^(?:!\/|syntax=|(?:-\*- )?coding[:=]|\/\s*<reference\b)/,
  /^(?:@ts-(?:check|nocheck|ignore|expect-error)\b|biome-ignore\b)/,
  /^(?:eslint|oxlint|stylelint)-(?:disable|enable)\b/,
  /^(?:(?:prettier|oxfmt)-ignore|tailwind-allow-arbitrary|(?:istanbul|c8|v8) ignore)\b/,
  /^(?:[#@]__(?:PURE|NO_SIDE_EFFECTS)__|[#@]\s*sourceMappingURL=|webpack\w+:|@vite-ignore\b)/,
  /^(?:noqa\b|ruff:|fmt:|isort:|pyright:|mypy:|pylint:|type:|pragma:)/i,
];
const shortcut =
  /\b(?:TODO|FIXME|HACK|XXX|ponytail|good enough|for now|quick fix|temporary (?:fix|workaround)|(?:fix|clean up|replace|revisit) (?:this )?later)\b|^(?:shortcut|workaround|best effort)\s*:/i;
const code =
  /^(?:(?:const|let|var|def|function|class|import|export)\s+\w+|(?:if|for|while)\s*\(|\w+(?:\.\w+)*\s*=\s*[^=]|[\w.]+\(.*\);?$|return\b.*;\s*$)/;

export function commentPolicy() {
  let previous = -1;
  return (line, end, raw, trailing = false) => {
    const text = raw.trim();
    if (exemptions.some((pattern) => pattern.test(text))) return;
    const adjacent = line === previous || (!trailing && line === previous + 1);
    previous = end;
    if (line !== end || adjacent || /[\r\n]/.test(text))
      return "Keep the explanation to one line. Do not stack comments.";
    if (shortcut.test(text))
      return "Resolve the shortcut or state the concrete constraint or risk.";
    if (!text || /^[-=*_#/]{3}|^[\w -]+:$/.test(text))
      return "Remove the banner or section label.";
    if (code.test(text)) return "Remove commented-out code.";
    if (text.length > 110)
      return "Keep only the non-obvious reason, constraint or risk (110 characters max).";
  };
}
