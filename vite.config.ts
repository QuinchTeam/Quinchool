import { defineConfig } from "vite-plus";
import type { OxlintConfig } from "vite-plus/lint";
import staged from "./.oxlintrc.staged.json";

export default defineConfig({
  lint: {
    jsPlugins: ["./apps/web/scripts/lint/index.mjs"],
    ignorePatterns: [
      "**/.next/**",
      "**/next-env.d.ts",
      "**/dist/**",
      "**/dist-test/**",
    ],
    plugins: ["typescript"],
    options: { typeAware: true, typeCheck: true },
    overrides: staged.overrides as OxlintConfig["overrides"],
  },
  fmt: {
    printWidth: 80,
    ignorePatterns: [
      "pnpm-lock.yaml",
      "**/.next/**",
      "**/next-env.d.ts",
      "**/dist/**",
      "**/dist-test/**",
    ],
  },
  staged: {
    "*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}": [
      "node node_modules/vite-plus/bin/vp lint --config .oxlintrc.staged.json --fix",
      "node node_modules/vite-plus/bin/vp fmt",
    ],
    "*.{css,scss,html,json,jsonc,yaml,yml,md,mdx}":
      "node node_modules/vite-plus/bin/vp fmt",
    "apps/web/**/*.{css,js,jsx,mjs,cjs,ts,tsx,mts,cts,mdx}":
      "node apps/web/scripts/lint/check-tailwind-arbitrary.mjs",
    "*.py": [
      "node scripts/lint/ruff.mjs check --fix",
      "node scripts/lint/ruff.mjs format",
    ],
    "apps/**/{*.{js,jsx,mjs,cjs,ts,tsx,mts,cts,jsonc,html,htm,py},Dockerfile}":
      "node scripts/lint/check-comments.mjs",
    "*": "node node_modules/secretlint/bin/secretlint.js --no-glob --no-gitignore",
  },
});
