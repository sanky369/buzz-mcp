#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";

const repoRoot = path.resolve(new URL("..", import.meta.url).pathname);
const source = path.join(repoRoot, "cep-panel");
const extensionId = "com.sanket.premiere-mcp-automation";

function targetDir() {
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library/Application Support/Adobe/CEP/extensions", extensionId);
  }
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData/Roaming");
    return path.join(appData, "Adobe/CEP/extensions", extensionId);
  }
  return path.join(os.homedir(), ".adobe/CEP/extensions", extensionId);
}

async function copyExtension() {
  const destination = targetDir();
  await fs.rm(destination, { recursive: true, force: true });
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.cp(source, destination, { recursive: true });
  return destination;
}

function enableDebugMode() {
  if (process.platform === "darwin") {
    for (const version of ["9", "10", "11", "12"]) {
      spawnSync("defaults", ["write", `com.adobe.CSXS.${version}`, "PlayerDebugMode", "1"], { stdio: "ignore" });
    }
    return "Enabled PlayerDebugMode for CSXS 9-12.";
  }
  if (process.platform === "win32") {
    return "Set PlayerDebugMode manually or sign/package the extension for production installs.";
  }
  return "Debug mode setup skipped on this platform.";
}

const destination = await copyExtension();
const debugMessage = enableDebugMode();
console.log(JSON.stringify({ ok: true, destination, debugMessage }, null, 2));

