#!/usr/bin/env node
/**
 * scripts/verify-platform.mjs — Platform and toolchain verification.
 *
 * Checks platform compatibility, OS, architecture, and verifies whether
 * Kong 3.9.1, Docker, Node, and Java match the pinned versions in manifest.json.
 *
 * Usage:  node scripts/verify-platform.mjs           (diagnostic report)
 *         node scripts/verify-platform.mjs --strict  (fails with exit 1 if pinned Kong is missing)
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const exec = promisify(execFile);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.join(scriptDir, "..", "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

const PINNED_KONG = manifest.gateway?.pinnedVersion || "3.9.1";
const strictMode = process.argv.includes("--strict");

console.log("=== NaruProf Platform Verification ===");
console.log(`OS: ${os.type()} ${os.release()} (${os.platform()})`);
console.log(`Architecture: ${os.arch()}`);
console.log(`CPUs: ${os.cpus().length}`);
console.log(`Total Memory: ${(os.totalmem() / (1024 ** 3)).toFixed(1)} GB`);
console.log("---------------------------------------");

let hasErrors = false;

async function checkTool(name, cmd, args, validator) {
  try {
    const { stdout, stderr } = await exec(cmd, args);
    const output = (stdout || stderr).trim();
    const result = validator ? validator(output) : { ok: true, version: output };
    if (result.ok) {
      console.log(`[PASS] ${name}: ${result.version}`);
    } else {
      console.log(`[FAIL] ${name}: ${result.version} (expected: ${result.expected})`);
      hasErrors = true;
    }
    return result;
  } catch (error) {
    const msg = error.code === "ENOENT" ? "not installed" : (error.message || "error");
    console.log(`[WARN] ${name}: unavailable (${msg})`);
    if (strictMode) hasErrors = true;
    return { ok: false, version: "unavailable" };
  }
}

await checkTool("Node.js", "node", ["--version"], (v) => {
  const match = v.match(/^v?(\d+)/);
  const major = match ? parseInt(match[1], 10) : 0;
  return { ok: major >= 18, version: v, expected: ">= 18.x" };
});

await checkTool("Kong", "kong", ["version"], (v) => {
  const clean = v.replace(/^kong\s*/i, "").trim();
  const ok = clean.startsWith(PINNED_KONG);
  return { ok, version: clean, expected: PINNED_KONG };
});

await checkTool("Docker Client", "docker", ["version", "--format", "{{.Client.Version}}"], null);
await checkTool("Docker Daemon", "docker", ["info", "--format", "{{.Server.Version}}"], null);

await checkTool("Java", "java", ["-version"], (output) => {
  const match = output.match(/version "([^"]+)"/);
  const v = match ? match[1] : output.split("\n")[0];
  const major = parseInt(v.split(".")[0], 10);
  return { ok: major >= 21, version: v, expected: ">= 21 LTS" };
});

console.log("=======================================");
if (hasErrors && strictMode) {
  console.error("Platform verification failed in strict mode.");
  process.exit(1);
} else {
  console.log("Platform verification complete.");
}
