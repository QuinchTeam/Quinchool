import { execFileSync } from "node:child_process";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

if (process.platform !== "linux")
  throw new Error(
    "Automatic startup requires systemd on Linux. Use pnpm runner in the foreground on other systems.",
  );

const home = homedir();
const directory = join(home, ".local/share/quinchool/runner");
const units = join(home, ".config/systemd/user");
const service = "quinchool-runner.service";
const systemctl = (...args) =>
  execFileSync("systemctl", ["--user", ...args], { stdio: "inherit" });

const node = process.execPath;
const path = [
  dirname(node),
  join(home, ".local/bin"),
  "/usr/local/bin",
  "/usr/bin",
  "/bin",
].join(":");
if (/["%$\\\r\n]/.test(path))
  throw new Error("Unsupported home or Node path for the systemd unit.");

// Run a private copy so changing branches cannot change the code that runs at login.
await mkdir(directory, { recursive: true, mode: 0o700 });
await mkdir(units, { recursive: true });
for (const file of [
  "runner.mjs",
  "runner-connect.mjs",
  "runner-alerts.mjs",
  "runner-search.mjs",
  "runner-lease.mjs",
])
  await copyFile(new URL(file, import.meta.url), join(directory, file));

await writeFile(
  join(units, service),
  `[Unit]
Description=Quinchool job listing runner

[Service]
Type=exec
WorkingDirectory=%h/.local/share/quinchool/runner
Environment="PATH=${path}"
ExecStart="${node}" runner.mjs
Restart=on-failure
RestartSec=10
UMask=0077

[Install]
WantedBy=default.target
`,
  { mode: 0o600 },
);
systemctl("daemon-reload");
systemctl("enable", service);
systemctl("restart", service);
