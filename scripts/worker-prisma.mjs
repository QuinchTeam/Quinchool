// CI only. Generate a workerd client from the same schema without changing
// the local Node generator or pointing migrations at a different directory.
import { execFileSync } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";

const schema = await readFile("packages/prisma/schema.prisma", "utf8");
const target = "packages/prisma/worker.prisma";
const worker = schema.replace(
  'moduleFormat = "cjs"',
  'moduleFormat = "esm"\n  runtime = "workerd"\n  importFileExtension = "js"',
);
if (schema === worker) throw new Error("Check the Prisma generator runtime.");
await writeFile(target, worker, { flag: "wx" });
try {
  execFileSync("pnpm", ["exec", "prisma", "generate", "--schema", target], {
    stdio: "inherit",
  });
} finally {
  await rm(target);
}
