#!/usr/bin/env node
/**
 * scripts/launch-remote-peers.mjs — Remote-peers mode launcher for naruprof-kong.
 *
 * Starts ONLY the local Kong gateway container and connects to already-running
 * remote services (NARU, Vert.x, Renderer, Twin/Ditto) via URL environment variables.
 * Never spawns substitute local backends and never kills/resets remote services.
 */
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const gatewayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const composeFile = path.join(gatewayDir, "docker-compose.remote.yml");

const vertxUrl = (process.env.VERTX_URL || "http://127.0.0.1:8081").replace(/\/+$/, "");
const rendererUrl = (process.env.RENDERER_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");
const naruUrl = (process.env.NARU_HTTP_URL || "http://127.0.0.1:8082").replace(/\/+$/, "");
const twinUrl = (process.env.TWIN_URL || "http://127.0.0.1:8083").replace(/\/+$/, "");
const kongTsIp = process.env.KONG_TS_IP || "127.0.0.1";
const kongPublicPort = process.env.KONG_PUBLIC_PORT || "8080";
const checkOnly = process.argv.includes("--check-only");
const isDown = process.argv.includes("--down");

if (isDown) {
  const down = spawn("docker", ["compose", "-f", composeFile, "down"], {
    cwd: gatewayDir,
    stdio: "inherit"
  });
  down.on("exit", (code) => process.exit(code || 0));
} else {
  // 1. Validate GATEWAY_TO_VERTX_TOKEN
  if (!process.env.GATEWAY_TO_VERTX_TOKEN && !checkOnly) {
    console.error("[ERROR] GATEWAY_TO_VERTX_TOKEN must be set before starting Kong in remote-peers mode.");
    process.exit(1);
  }

  // 2. Generate kong-remote.yml from VERTX_URL and RENDERER_URL
  const gen = spawnSync(process.execPath, [path.join(gatewayDir, "config", "generate-config.mjs"), "--remote-peers"], {
    cwd: gatewayDir,
    env: { ...process.env, VERTX_URL: vertxUrl, RENDERER_URL: rendererUrl },
    stdio: "inherit"
  });
  if (gen.status !== 0) {
    process.exit(gen.status || 1);
  }

  // 3. Probe remote peers privately without role tokens (bounded timeout)
  const peers = [
    { name: "renderer", url: `${rendererUrl}/`, optional: false },
    { name: "vertx", url: `${vertxUrl}/internal/health/ready`, optional: false },
    { name: "naru", url: `${naruUrl}/internal/health/ready`, optional: false },
    { name: "twin", url: `${twinUrl}/internal/health/ready`, optional: true }
  ];

  async function probePeer(peer) {
    try {
      const res = await fetch(peer.url, { method: "GET", signal: AbortSignal.timeout(4000) });
      return { ...peer, ok: res.ok, status: res.status };
    } catch (err) {
      return { ...peer, ok: false, status: 0, error: err.message };
    }
  }

  const results = await Promise.all(peers.map(probePeer));
  let coreReady = true;
  for (const r of results) {
    const tag = r.ok ? "READY" : r.optional ? "DEGRADED (optional)" : "UNREACHABLE";
    console.log(`[${tag}] ${r.name} -> ${r.url} (status=${r.status}${r.error ? `, err=${r.error}` : ""})`);
    if (!r.ok && !r.optional) {
      coreReady = false;
    }
  }

  if (checkOnly) {
    process.exit(coreReady ? 0 : 1);
  }

  if (!coreReady) {
    console.warn("[WARN] One or more core remote peers are unreachable. Starting local Kong only (no substitute backends will be spawned).");
  }

  // 4. Start ONLY local Kong container
  console.log(`[INFO] Starting local Kong container on ${kongTsIp}:${kongPublicPort} -> Vert.x=${vertxUrl}, Renderer=${rendererUrl}`);
  const up = spawn("docker", ["compose", "-f", composeFile, "up"], {
    cwd: gatewayDir,
    env: {
      ...process.env,
      KONG_TS_IP: kongTsIp,
      KONG_PUBLIC_PORT: kongPublicPort
    },
    stdio: "inherit"
  });

  const shutdown = () => {
    spawn("docker", ["compose", "-f", composeFile, "down"], { cwd: gatewayDir, stdio: "inherit" })
      .on("exit", () => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  up.on("exit", (code) => process.exit(code || 0));
}
