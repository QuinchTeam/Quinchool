import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Resolve Python relative to the workspace even when a different virtualenv is active.
const executable = fileURLToPath(
  new URL(
    process.platform === "win32"
      ? "../../apps/ai/.venv/Scripts/python.exe"
      : "../../apps/ai/.venv/bin/python",
    import.meta.url,
  ),
);
const result = spawnSync(executable, process.argv.slice(2), {
  stdio: "inherit",
});
if (result.error) {
  console.error(
    "Install apps/ai/requirements-dev.txt into apps/ai/.venv to run AI checks.",
  );
}
process.exit(result.status ?? 1);
