#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

const repoRoot = path.resolve(new URL("..", import.meta.url).pathname);
const releaseDir = path.join(repoRoot, "release");
const packageDir = path.join(releaseDir, "premiere-mcp-automation");

await fs.rm(packageDir, { recursive: true, force: true });
await fs.mkdir(packageDir, { recursive: true });

const entries = [
  "README.md",
  "docs",
  "schemas",
  "examples",
  "cep-panel",
  "mcp-server/package.json",
  "mcp-server/package-lock.json",
  "mcp-server/tsconfig.json",
  "mcp-server/src",
  "scripts"
];

for (const entry of entries) {
  const from = path.join(repoRoot, entry);
  const to = path.join(packageDir, entry);
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.cp(from, to, { recursive: true });
}

const zipPath = path.join(releaseDir, "premiere-mcp-automation.zip");
await fs.rm(zipPath, { force: true });
const zip = spawnSync("zip", ["-qr", zipPath, "premiere-mcp-automation"], { cwd: releaseDir });
if (zip.status !== 0) {
  console.error(zip.stderr.toString());
  process.exit(zip.status || 1);
}

console.log(JSON.stringify({ ok: true, packageDir, zipPath }, null, 2));

