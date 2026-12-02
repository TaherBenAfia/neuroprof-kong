#!/usr/bin/env node
/**
 * scripts/launch-integrated.mjs — Integrated runner for full NaruProf compose stack.
 *
 * Operational safety:
 * - Normal shutdown: `docker compose down` (PRESERVES all persistent named volumes).
 * - Destructive reset: `node scripts/launch-integrated.mjs --reset --confirm`
 *   (Requires explicit flag, displays clear warning, destroys volumes and resets profile).
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const gatewayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const compose = path.join(gatewayDir, "docker-compose.integrated.yml");
const dataDir = path.join(gatewayDir, ".data");
const profileFile = path.join(dataDir, "profile-id");

const args = process.argv.slice(2);
const isReset = args.includes("--reset") || args.includes("--reset-volumes");
const isConfirm = args.includes("--confirm") || args.includes("-y");
const isDownOnly = args.includes("--down") || args.includes("down");

// Handle Destructive Reset Operation
if (isReset) {
  if (!isConfirm) {
    console.error(`
================================================================================
[CAUTION] DESTRUCTIVE RESET OPERATION DETECTED
================================================================================
Running this command with --confirm will permanently destroy:
  - Docker volume: naruprof_vertx_data  (Student progress, state, local database)
  - Docker volume: naruprof_naru_data   (EEG signals, calibration metrics, models)
  - Docker volume: naruprof_ditto_data  (Digital twin state, policies, thing schemas)
  - Local state:   ${profileFile}

Normal shutdowns (Ctrl+C, --down) DO NOT delete these volumes.
To proceed with complete data erasure, execute:
  node scripts/launch-integrated.mjs --reset --confirm
================================================================================
`);
    process.exit(1);
  }

  console.warn("\n[WARNING] Executing destructive volume reset on integrated stack...");
  const resetDown = spawn("docker", ["compose", "-f", compose, "down", "-v"], {
    cwd: gatewayDir,
    stdio: "inherit"
  });

  resetDown.on("exit", (code) => {
    if (fs.existsSync(profileFile)) {
      fs.unlinkSync(profileFile);
      console.log(`[INFO] Removed persistent profile identity: ${profileFile}`);
    }
    console.log("[INFO] Destructive reset complete. All volumes and state purged.");
    process.exit(code || 0);
  });
  // Prevent further execution
} else if (isDownOnly) {
  // Normal non-destructive shutdown
  console.log("[INFO] Executing standard non-destructive compose down (preserving volumes)...");
  const down = spawn("docker", ["compose", "-f", compose, "down"], {
    cwd: gatewayDir,
    stdio: "inherit"
  });
  down.on("exit", (code) => {
    console.log("[INFO] Integrated containers stopped. Persistent volumes preserved.");
    process.exit(code || 0);
  });
} else {
  // Normal launch flow
  fs.mkdirSync(dataDir, { recursive: true });

  // Standard UUID validation
  const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  let profileId;
  if (fs.existsSync(profileFile)) {
    profileId = fs.readFileSync(profileFile, "utf8").trim();
  }
  if (!profileId || !UUID_REGEX.test(profileId)) {
    profileId = crypto.randomUUID();
    fs.writeFileSync(profileFile, profileId, { encoding: "utf8", mode: 0o600 });
    console.log(`Initialized persistent profile identity: ${profileId}`);
  } else {
    console.log(`Loaded existing persistent profile identity: ${profileId}`);
  }

  // Generate per-launch role-scoped tokens if not already provided
  const REQUIRED_TOKENS = [
    "GATEWAY_TO_VERTX_TOKEN",
    "RENDERER_TO_VERTX_TOKEN",
    "VERTX_TO_NARU_TOKEN",
    "VERTX_TO_TWIN_TOKEN",
    "TWIN_TO_NARU_TOKEN"
  ];

  const env = { ...process.env, NARUPROF_PROFILE_ID: profileId };

  for (const name of REQUIRED_TOKENS) {
    if (!env[name]) {
      env[name] = crypto.randomBytes(32).toString("hex");
      console.log(`Generated credential for ${name}`);
    }
  }

  // Read version manifest
  const manifestPath = path.join(gatewayDir, "manifest.json");
  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      console.log(`Launching NaruProf assembly v${manifest.version} (contract: ${manifest.contractVersion || "integration-v1"})`);
    } catch {}
  }

  console.log("Starting docker compose (persistent volumes attached)...");
  const child = spawn("docker", ["compose", "-f", compose, "up", "--build"], {
    cwd: gatewayDir,
    stdio: "inherit",
    env
  });

  async function shutdown() {
    console.log("\n[INFO] Graceful shutdown initiated. Stopping containers (preserving persistent volumes)...");
    try {
      child.kill("SIGTERM");
    } catch {}
    // Standard compose down WITHOUT -v to preserve volumes
    const down = spawn("docker", ["compose", "-f", compose, "down"], {
      cwd: gatewayDir,
      stdio: "inherit"
    });
    down.on("exit", () => {
      console.log("[INFO] Compose stack stopped cleanly. Persistent data intact.");
      process.exit(0);
    });
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
