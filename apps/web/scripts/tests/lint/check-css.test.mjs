import { expect, test } from "vite-plus/test";
import { checkCss } from "../../lint/check-css.mjs";

const file = "src/app/globals.css";
const tokens = `  --card: white;
  --card-foreground: black;

  --input-fill: gray;`;
const css = `@theme inline {
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
}

:root {
${tokens}
}

.dark {
${tokens.replace("white", "gray")}
}

@layer base {}

input:-webkit-autofill { color: black; }

@keyframes fade {}`;

test("allows private variables and different light and dark values", () => {
  expect(() => checkCss(css, file)).not.toThrow();
});

test.each([
  [css.replace("--input-fill", "--fill"), /Match :root/],
  [css.replace("\n\n  --input", "\n  --input"), /Match :root/],
  [css.replace("--color-card:", "--color-panel:"), /immediately after/],
  [css.replace("--color-card-foreground", "--color-other"), /color groups/],
  [css.replace("var(--card)", "var(--input-fill)"), /Map --color-card/],
  [css.replace("\n\n.dark", "\n.dark"), /one blank line/],
  [css + "\n\n@utility late {}", /before @keyframes/],
  [
    css.replace("@layer base {}", "@layer base { input:autofill {} }"),
    /outside layers/,
  ],
  [css + "\n/* section\nheading */", /one line/],
  [css + "\n/* shortcut: fix later */", /shortcut/],
  [css + "\n/* === Theme === */", /banner/],
])("rejects inconsistent global styles (%#)", (source, message) => {
  expect(() => checkCss(source, file)).toThrow(message);
});

test("shared styles link SVG backgrounds instead of embedding them", () => {
  const background = (url) => `.panel { background-image: url("${url}"); }`;
  const shared = "src/shared/panel.css";
  expect(() =>
    checkCss(background("/textures/grain-light.svg"), shared),
  ).not.toThrow();
  expect(() =>
    checkCss(background("data:image/svg+xml;base64,PHN2Zy8+"), shared),
  ).toThrow(/public\/textures/);
});
