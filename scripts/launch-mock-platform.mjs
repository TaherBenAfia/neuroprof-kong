#!/usr/bin/env node
/**
 * scripts/launch-mock-platform.mjs — Standalone orchestrator for the NaruProf Mock Platform.
 *
 * Spawns all independent mock services:
 * - naru-mock (port 9090)
 * - ditto-mock (port 8083)
 * - vertx-mock (port 8081)
 * - renderer-mock (port 3000)
 *
 * Provides health polling, signal handling, and clean shutdown.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const gatewayDir = path.resolve(scriptDir, "..");
const mocksDir = path.join(gatewayDir, "mocks");

const DEFAULT_DESKTOP_SECRET = "naruprof-local-stub-secret-desktop-token-at-least-64-characters-long-for-valid-verification";

const tokens = {
  GATEWAY_TO_VERTX_TOKEN: process.env.GATEWAY_TO_VERTX_TOKEN || "mock-gateway-to-vertx-token",
  VERTX_TO_NARU_TOKEN: process.env.VERTX_TO_NARU_TOKEN || "mock-vertx-to-naru-token",
  VERTX_TO_TWIN_TOKEN: process.env.VERTX_TO_TWIN_TOKEN || "mock-vertx-to-twin-token",
  LH_DESKTOP_API_SECRET: process.env.LH_DESKTOP_API_SECRET || DEFAULT_DESKTOP_SECRET,
  NARUPROF_PROFILE_ID: process.env.NARUPROF_PROFILE_ID || "f7933216-20db-49cb-90e0-3a9d5396966d"
};

const services = [
  {
    name: "naru-mock",
    script: path.join(mocksDir, "naru", "naru-mock.mjs"),
    port: 9090,
    healthUrl: "http://127.0.0.1:9090/health",
    env: {
      NARU_PORT: "9090",
      VERTX_TO_NARU_TOKEN: tokens.VERTX_TO_NARU_TOKEN,
      NARUPROF_PROFILE_ID: tokens.NARUPROF_PROFILE_ID
    }
  },
  {
    name: "ditto-mock",
    script: path.join(mocksDir, "ditto", "ditto-mock.mjs"),
    port: 8083,
    healthUrl: "http://127.0.0.1:8083/health",
    env: {
      DITTO_PORT: "8083",
      VERTX_TO_TWIN_TOKEN: tokens.VERTX_TO_TWIN_TOKEN,
      NARUPROF_PROFILE_ID: tokens.NARUPROF_PROFILE_ID
    }
  },
  {
    name: "vertx-mock",
    script: path.join(mocksDir, "vertx", "vertx-mock.mjs"),
    port: 8081,
    healthUrl: "http://127.0.0.1:8081/internal/health/ready",
    env: {
      VERTX_PORT: "8081",
      NARU_HTTP_URL: "http://127.0.0.1:9090",
      TWIN_URL: "http://127.0.0.1:8083",
      GATEWAY_TO_VERTX_TOKEN: tokens.GATEWAY_TO_VERTX_TOKEN,
      VERTX_TO_NARU_TOKEN: tokens.VERTX_TO_NARU_TOKEN,
      VERTX_TO_TWIN_TOKEN: tokens.VERTX_TO_TWIN_TOKEN,
      LH_DESKTOP_API_SECRET: tokens.LH_DESKTOP_API_SECRET,
      NARUPROF_PROFILE_ID: tokens.NARUPROF_PROFILE_ID
    }
  },
  {
    name: "renderer-mock",
    script: path.join(mocksDir, "renderer", "renderer-mock.mjs"),
    port: 3000,
    healthUrl: "http://127.0.0.1:3000/health",
    env: {
      RENDERER_PORT: "3000"
    }
  },
  {
    name: "kong-gateway-mock",
    script: path.join(mocksDir, "gateway", "kong-gateway-mock.mjs"),
    port: 8080,
    healthUrl: "http://127.0.0.1:8080/health",
    env: {
      KONG_PORT: "8080",
      VERTX_URL: "http://127.0.0.1:8081",
      RENDERER_URL: "http://127.0.0.1:3000",
      GATEWAY_TO_VERTX_TOKEN: tokens.GATEWAY_TO_VERTX_TOKEN
    }
  }
];

const children = [];

async function waitForHttp(url, label, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await delay(200);
  }
  throw new Error(`${label} failed to become ready at ${url}`);
}

async function start() {
  console.log("================================================================================");
  console.log("Starting NaruProf Mock Platform Services...");
  console.log("================================================================================");

  for (const s of services) {
    console.log(`Starting ${s.name} on port ${s.port}...`);
    const child = spawn(process.execPath, [s.script], {
      cwd: gatewayDir,
      env: { ...process.env, ...s.env },
      stdio: "inherit"
    });
    children.push({ name: s.name, child });
  }

  // Wait for all mocks to be healthy
  console.log("Awaiting mock health probes...");
  for (const s of services) {
    await waitForHttp(s.healthUrl, s.name);
    console.log(`[READY] ${s.name} responding at ${s.healthUrl}`);
  }

  console.log("================================================================================");
  console.log("All mock services are online and healthy.");
  console.log(`GATEWAY_TO_VERTX_TOKEN: ${tokens.GATEWAY_TO_VERTX_TOKEN}`);
  console.log("Press Ctrl+C to stop all mocks cleanly.");
  console.log("================================================================================");
}

async function stop() {
  console.log("\nShutting down mock platform services...");
  for (const { name, child } of children) {
    try {
      child.kill("SIGTERM");
      console.log(`[STOPPED] ${name}`);
    } catch {}
  }
  process.exit(0);
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);

start().catch(err => {
  console.error("Failed to start mock platform:", err);
  stop();
});
