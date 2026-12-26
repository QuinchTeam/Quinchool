import { defineConfig } from "vite-plus";
import type { OxlintConfig } from "vite-plus/lint";
import staged from "../../.oxlintrc.staged.json";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  lint: {
    // Load the Web architecture rules for workspace lint and CI.
    jsPlugins: ["./scripts/lint/index.mjs"],
    ignorePatterns: [".next/**", "next-env.d.ts"],
    plugins: ["react", "nextjs", "typescript"],
    // Reuse staged rules with globs relative to the Web workspace.
    overrides: staged.overrides
      .filter((override) =>
        override.files.every((file) => file.startsWith("apps/web/")),
      )
      .map((override) => ({
        ...override,
        files: override.files.map((file) => file.replace(/^apps\/web\//, "")),
      })) as OxlintConfig["overrides"],
    options: { typeAware: true, typeCheck: true },
  },
  fmt: {
    printWidth: 80,
    ignorePatterns: [".next/**", "next-env.d.ts"],
  },
  test: {
    include: ["tests/**/*.test.{ts,tsx}", "scripts/**/*.test.mjs"],
  },
});
