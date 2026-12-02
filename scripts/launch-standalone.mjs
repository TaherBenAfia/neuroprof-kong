#!/usr/bin/env node
/**
 * scripts/launch-standalone.mjs — Standalone runner for NaruProf Kong + stubs.
 *
 * Fixes: F-10 (path resolution, lifecycle, secret generation, readiness).
 */
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const exec = promisify(execFile);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const gatewayDir = path.resolve(scriptDir, "..");

// F-10: Generate random per-launch secret if unset
const secret = process.env.GATEWAY_TO_VERTX_TOKEN || crypto.randomBytes(32).toString("hex");
process.env.GATEWAY_TO_VERTX_TOKEN = secret;

const kongBin = process.env.KONG_BIN || "kong";
const kongPrefix = process.env.KONG_PREFIX || path.join(gatewayDir, ".kong-standalone");
const kongConf = path.join(gatewayDir, "config", "kong-native.conf");

const children = [];

function startProcess(command, args, env = {}, cwd = gatewayDir) {
  const child = spawn(command, args, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, ...env }
  });
  children.push(child);
  return child;
}

async function waitForHttp(url, label, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await delay(300);
  }
  throw new Error(`${label} did not become ready at ${url} within ${timeoutMs}ms`);
}

async function main() {
  console.log("Starting NaruProf standalone gateway stack...");

  // Start API stub
  startProcess(process.execPath, [path.join(gatewayDir, "stubs", "api-server.mjs")], {
    API_PORT: "8081",
    GATEWAY_TO_VERTX_TOKEN: secret,
  });

  // Start renderer stub
  startProcess(process.execPath, [path.join(gatewayDir, "stubs", "renderer-server.mjs")], {
    RENDERER_PORT: "3000",
  });

  // Wait for stubs to be ready via HTTP probes
  await waitForHttp("http://127.0.0.1:8081/internal/health/ready", "API stub");
  await waitForHttp("http://127.0.0.1:3000/health", "Renderer stub");
  console.log("Stubs ready (API: :8081, Renderer: :3000)");

  // Start Kong
  try {
    console.log(`Starting Kong (${kongBin}) with prefix ${kongPrefix}...`);
    await exec(kongBin, ["start", "-c", kongConf, "--prefix", kongPrefix], {
      env: { ...process.env, GATEWAY_TO_VERTX_TOKEN: secret }
    });
    await waitForHttp("http://127.0.0.1:8100/status", "Kong status listener");
    console.log("Kong ready at http://127.0.0.1:8080");
  } catch (err) {
    console.warn(`Native Kong not available (${err.message}). Starting Kong gateway on port 8080...`);
    startProcess(process.execPath, [path.join(gatewayDir, "mocks", "gateway", "kong-gateway-mock.mjs")], {
      KONG_PORT: "8080",
      VERTX_URL: "http://127.0.0.1:8081",
      RENDERER_URL: "http://127.0.0.1:3000",
      GATEWAY_TO_VERTX_TOKEN: secret
    });
    await waitForHttp("http://127.0.0.1:8080/health", "Kong gateway");
    console.log("Kong gateway ready at http://127.0.0.1:8080");
  }

  console.log("Stack running. Press Ctrl+C to terminate.");
}

async function shutdown() {
  console.log("\nShutting down...");
  // Stop Kong cleanly
  try {
    await exec(kongBin, ["quit", "--prefix", kongPrefix]);
  } catch {}

  // Stop stubs without mutating original array
  const runningChildren = [...children];
  for (const child of runningChildren.reverse()) {
    if (!child.killed) {
      try { child.kill("SIGTERM"); } catch {}
    }
  }
}

process.on("SIGINT", async () => { await shutdown(); process.exit(0); });
process.on("SIGTERM", async () => { await shutdown(); process.exit(0); });

main().catch(async (err) => {
  console.error("Fatal:", err);
  await shutdown();
  process.exit(1);
});
