import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const isLocal = process.argv.includes("--local");
const today = new Date().toISOString().slice(0, 10);
const backupDir = path.resolve("backups");
fs.mkdirSync(backupDir, { recursive: true });

const filename = isLocal
  ? `backup-local-${today}.sql`
  : `backup-${today}.sql`;
const outPath = path.join("backups", filename);

const args = [
  "wrangler",
  "d1",
  "export",
  "one4all-db",
  isLocal ? "--local" : "--remote",
  "--output",
  outPath,
];

console.log(`Running: npx ${args.join(" ")}`);
const res = spawnSync("npx", args, { stdio: "inherit", shell: true });
process.exit(res.status ?? 1);
