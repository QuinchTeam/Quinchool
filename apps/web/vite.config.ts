import { defineConfig } from "vite-plus";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  lint: {
    jsPlugins: ["./scripts/web-lint.mjs"],
    ignorePatterns: [".next/**", "next-env.d.ts"],
    plugins: ["react", "nextjs", "typescript"],
    rules: {
      "quinchool/features": "error",
      "quinchool/shared-ui": "error",
    },
    overrides: [
      {
        files: ["src/app/**/*.{js,jsx,ts,tsx}"],
        rules: { "quinchool/app-router": "error" },
      },
    ],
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
