import { spawn } from "node:child_process";

const python =
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python";
const server = spawn(
  python,
  [
    "-m",
    "uvicorn",
    "app.main:app",
    "--no-access-log",
    "--reload",
    "--port",
    "8000",
  ],
  {
    cwd: new URL("../../apps/ai/", import.meta.url),
    stdio: "inherit",
  },
);
server.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
