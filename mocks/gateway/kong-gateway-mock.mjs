#!/usr/bin/env node
/**
 * mocks/gateway/kong-gateway-mock.mjs — High-fidelity mock simulator for real Kong 3.9.1 DB-less Gateway.
 *
 * Implements exact gateway behavior configured in kong-native.yml and kong-integrated.yml:
 *
 * Pillar 01: Routes traffic
 * - Priority 200 (blocked): /admin, /metrics, /internal, /api/2, /apiary-native -> 404
 * - Priority 150/110/100: /api and /api/* -> Proxied to Vert.x (:8081)
 * - Priority 0 (catch-all): / and all remaining -> Proxied to Renderer (:3000)
 *
 * Pillar 02: Declarative configuration & Trust Plugin
 * - Simulates Lua plugin naruprof-trust:
 *   - Strips caller Authorization and X-Forwarded-* headers at edge
 *   - Strips X-NaruProf-* internal headers
 *   - Injects Authorization: Bearer <GATEWAY_TO_VERTX_TOKEN>
 *   - Preserves X-LearnHarness-Desktop capability header
 *   - Sanitizes X-Request-ID (alphanumeric, max 64 chars, or UUID)
 *   - Flushes SSE streams immediately with Cache-Control: no-cache, no-transform
 *   - Enforces 26 MiB payload size limiting
 *
 * Pillar 03: Launches the system
 * - Healthcheck: GET /health returns gateway and upstream status
 *
 * Pillar 04: Runs end-to-end tests
 * - Enables running integration and acceptance test suites against port 8080.
 */
import http from "node:http";
<<<<<<< HEAD
=======
import https from "node:https";
import fs from "node:fs";
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
import crypto from "node:crypto";
import path from "node:path";
import { URL } from "node:url";

const port = Number(process.env.KONG_PORT || process.env.PUBLIC_PORT || 8080);
<<<<<<< HEAD
const vertxUrl = process.env.VERTX_URL || "http://127.0.0.1:8081";
=======
const httpsPort = Number(process.env.KONG_HTTPS_PORT || 8443);
const sslCertPath = process.env.KONG_SSL_CERT || "";
const sslKeyPath = process.env.KONG_SSL_CERT_KEY || "";
const enableHttpsRedirect = process.env.ENABLE_HTTPS_REDIRECT === "true";

const vertxUrl = process.env.VERTX_URL || process.env.VERTX_PEER_1_URL || "http://127.0.0.1:8081";
const vertxPeer2Url = process.env.VERTX_PEER_2_URL || "";
const vertxTargets = [
  { url: vertxUrl.replace(/\/+$/, ""), weight: Number(process.env.VERTX_PEER_1_WEIGHT || 100), healthy: true, failures: 0 }
];
if (vertxPeer2Url) {
  vertxTargets.push({ url: vertxPeer2Url.replace(/\/+$/, ""), weight: Number(process.env.VERTX_PEER_2_WEIGHT || 100), healthy: true, failures: 0 });
}

let rrSlots = [];
function rebuildSlots() {
  rrSlots = [];
  const counts = vertxTargets.map((t) => Math.max(1, Math.round(t.weight / 25)));
  const maxCount = Math.max(...counts);
  for (let i = 0; i < maxCount; i++) {
    for (let j = 0; j < vertxTargets.length; j++) {
      if (i < counts[j]) rrSlots.push(vertxTargets[j]);
    }
  }
}
rebuildSlots();
let rrIndex = 0;

function pickVertxTarget() {
  const healthySlots = rrSlots.filter((t) => t.healthy);
  if (healthySlots.length > 0) {
    const chosen = healthySlots[rrIndex % healthySlots.length];
    rrIndex = (rrIndex + 1) % healthySlots.length;
    return chosen;
  }
  const chosen = rrSlots[rrIndex % rrSlots.length];
  rrIndex = (rrIndex + 1) % rrSlots.length;
  return chosen;
}

>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
const rendererUrl = process.env.RENDERER_URL || "http://127.0.0.1:3000";
const gatewayToken = process.env.GATEWAY_TO_VERTX_TOKEN || "mock-gateway-to-vertx-token";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._%-]+$/;
const REQUEST_ID_MAX_LEN = 64;

function sanitizeRequestId(raw) {
  if (!raw || typeof raw !== "string" || raw.length > REQUEST_ID_MAX_LEN || !REQUEST_ID_PATTERN.test(raw)) {
    return crypto.randomUUID();
  }
  return raw;
}

const BLOCKED_PREFIXES = [
  "/admin",
  "/metrics",
  "/internal",
  "/api/2",
  "/apiary-native"
];

function isBlockedPath(pathname) {
  for (const prefix of BLOCKED_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(prefix + "/")) {
      return true;
    }
  }
  return false;
}

function normalizePathname(rawPathname) {
  let decoded = rawPathname;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    // Keep raw if malformed percent-encoding
  }
  const normalized = path.posix.normalize(decoded);
  return normalized.startsWith("/") ? normalized : "/" + normalized;
}

<<<<<<< HEAD
export const server = http.createServer(async (req, res) => {
  const startTime = Date.now();
  const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);
  const pathname = normalizePathname(url.pathname);

=======
async function handleRequest(req, res) {
  const startTime = Date.now();
  const isTls = Boolean(req.socket?.encrypted);
  const url = new URL(req.url, `${isTls ? "https" : "http"}://${req.headers.host || "127.0.0.1"}`);
  const pathname = normalizePathname(url.pathname);

  if (!isTls && enableHttpsRedirect) {
    const hostOnly = (req.headers.host || "127.0.0.1").split(":")[0];
    res.writeHead(301, {
      Location: `https://${hostOnly}:${httpsPort}${req.url}`,
      "Cache-Control": "no-store"
    });
    return res.end();
  }

>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
  // Add Kong signature headers
  res.setHeader("Server", "kong/3.9.1-sim");
  res.setHeader("X-Kong-Proxy-Latency", "1");

  // Priority 200: Blocked native/management prefixes (Simulates request-termination plugin)
  if (isBlockedPath(pathname)) {
    res.writeHead(404, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Kong-Response-Latency": "1"
    });
    return res.end(JSON.stringify({ message: "An error occurred", code: "native_path_blocked" }));
  }

  // Health probe fallback for Kong Gateway
  if (pathname === "/health") {
    try {
      const probeRes = await fetch(`${rendererUrl}/`, { signal: AbortSignal.timeout(1000) });
      if (probeRes.ok) {
        await probeRes.arrayBuffer();
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store"
        });
        return res.end(JSON.stringify({ status: "UP", gateway: "kong-sim", version: "3.9.1" }));
      }
    } catch {}
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    return res.end(JSON.stringify({ status: "UP", gateway: "kong-sim", version: "3.9.1" }));
  }

  // Route to Vert.x API service: /api and /api/* (Priority 150, 110, 100)
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    const isStream = pathname === "/api/events" ||
      /^\/api\/chats\/[^/]+\/stream$/.test(pathname) ||
      /^\/api\/chats\/[^/]+\/side-chats\/[^/]+$/.test(pathname);

    // Apply naruprof-trust plugin transformations
    const clientIp = req.socket.remoteAddress || "127.0.0.1";
    const reqId = sanitizeRequestId(req.headers["x-request-id"]);
    const desktopCap = req.headers["x-learnharness-desktop"];

    // Build headers to forward to Vert.x
    const forwardHeaders = {};
    for (const [k, v] of Object.entries(req.headers)) {
      const lk = k.toLowerCase();
      // F-09: Strip caller authorization and forwarding metadata
      if (
        lk === "authorization" ||
        lk === "x-forwarded-for" ||
        lk === "x-forwarded-proto" ||
        lk === "x-forwarded-host" ||
        lk === "x-forwarded-port" ||
        lk === "x-kong-request-id" ||
        lk.startsWith("x-naruprof-")
      ) {
        continue;
      }
      forwardHeaders[k] = v;
    }

    // Inject gateway trust token and trusted forwarded metadata (never trust caller X-Forwarded-Proto)
    forwardHeaders["authorization"] = `Bearer ${gatewayToken}`;
    forwardHeaders["x-forwarded-proto"] = req.socket?.encrypted ? "https" : "http";
    forwardHeaders["x-forwarded-for"] = clientIp;
    forwardHeaders["x-forwarded-host"] = req.headers.host || "127.0.0.1:8080";
    forwardHeaders["x-request-id"] = reqId;

    if (desktopCap) {
      forwardHeaders["x-learnharness-desktop"] = desktopCap;
    }

    // Size limit check (26 MiB limit per request-size-limiting plugin)
    const MAX_PAYLOAD_BYTES = 26 * 1024 * 1024;
    const contentLength = Number(req.headers["content-length"] || 0);
    if (contentLength > MAX_PAYLOAD_BYTES) {
      res.writeHead(413, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      });
      return res.end(JSON.stringify({ code: "payload_too_large", message: "Payload exceeds 26MB" }));
    }

    // Read request body if non-GET/HEAD
    let bodyBuffers = [];
    let receivedBytes = 0;
    if (!["GET", "HEAD"].includes(req.method)) {
      for await (const chunk of req) {
        receivedBytes += chunk.length;
        if (receivedBytes > MAX_PAYLOAD_BYTES) {
          res.writeHead(413, {
            "Content-Type": "application/json",
            "Cache-Control": "no-store"
          });
          return res.end(JSON.stringify({ code: "payload_too_large", message: "Payload exceeds 26MB" }));
        }
        bodyBuffers.push(chunk);
      }
    }
    const bodyPayload = Buffer.concat(bodyBuffers);

<<<<<<< HEAD
    try {
      const upstreamTarget = `${vertxUrl}${req.url}`;
=======
    const selectedTarget = pickVertxTarget();
    try {
      const upstreamTarget = `${selectedTarget.url}${req.url}`;
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
      delete forwardHeaders["host"];

      const upstreamRes = await fetch(upstreamTarget, {
        method: req.method,
        headers: forwardHeaders,
        body: ["GET", "HEAD"].includes(req.method) ? undefined : bodyPayload,
        duplex: "half"
      });
<<<<<<< HEAD
=======
      selectedTarget.healthy = true;
      selectedTarget.failures = 0;
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)

      const responseHeaders = {};
      for (const [k, v] of upstreamRes.headers.entries()) {
        const lk = k.toLowerCase();
        if (lk !== "transfer-encoding" && lk !== "content-encoding") {
          responseHeaders[k] = v;
        }
      }

      const ct = (upstreamRes.headers.get("content-type") || "").toLowerCase();
      if (isStream || ct.includes("text/event-stream") || ct.includes("application/x-ndjson")) {
        responseHeaders["cache-control"] = "no-cache, no-transform";
        responseHeaders["x-accel-buffering"] = "no";
      }
      responseHeaders["x-kong-upstream-latency"] = String(Date.now() - startTime);

      res.writeHead(upstreamRes.status, responseHeaders);

      if (upstreamRes.body) {
        const reader = upstreamRes.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
      }
      return res.end();
    } catch (err) {
<<<<<<< HEAD
=======
      selectedTarget.failures += 1;
      if (vertxTargets.length > 1) {
        selectedTarget.healthy = false;
        // Schedule passive recovery probe in background
        setTimeout(async () => {
          try {
            const probe = await fetch(`${selectedTarget.url}/internal/health/ready`, { signal: AbortSignal.timeout(1000) });
            if (probe.ok) {
              selectedTarget.healthy = true;
              selectedTarget.failures = 0;
            }
          } catch {}
        }, 250).unref();
      }
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
      res.writeHead(502, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Kong-Response-Latency": String(Date.now() - startTime)
      });
      return res.end(JSON.stringify({ code: "bad_gateway", message: "Failed to connect to Vert.x upstream: " + err.message }));
    }
  }

  // Route to Renderer service: / and catch-all (Priority 0)
  try {
    const upstreamTarget = `${rendererUrl}${req.url}`;
    const rendererHeaders = {};
    for (const [k, v] of Object.entries(req.headers)) {
      const lk = k.toLowerCase();
      if (
        lk === "host" ||
        lk === "authorization" ||
        lk === "x-learnharness-desktop" ||
        lk === "x-forwarded-for" ||
        lk === "x-forwarded-proto" ||
        lk === "x-forwarded-host" ||
        lk === "x-forwarded-port" ||
        lk === "x-kong-request-id" ||
        lk.startsWith("x-naruprof-")
      ) {
        continue;
      }
      rendererHeaders[k] = v;
    }
    rendererHeaders["x-forwarded-proto"] = req.socket?.encrypted ? "https" : "http";
    rendererHeaders["x-forwarded-for"] = req.socket.remoteAddress || "127.0.0.1";

    const upstreamRes = await fetch(upstreamTarget, {
      method: req.method,
      headers: rendererHeaders
    });

    const responseHeaders = {};
    for (const [k, v] of upstreamRes.headers.entries()) {
      const lk = k.toLowerCase();
      if (lk !== "transfer-encoding" && lk !== "content-encoding") {
        responseHeaders[k] = v;
      }
    }
    responseHeaders["x-kong-upstream-latency"] = String(Date.now() - startTime);

    res.writeHead(upstreamRes.status, responseHeaders);
    const data = await upstreamRes.arrayBuffer();
    return res.end(Buffer.from(data));
  } catch (err) {
    res.writeHead(502, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    });
    return res.end(JSON.stringify({ code: "bad_gateway", message: "Failed to connect to Renderer upstream" }));
  }
<<<<<<< HEAD
});

if (process.env.NODE_ENV !== "test" && process.argv[1] === import.meta.filename) {
  server.listen(port, "0.0.0.0", () => {
    console.log(`[kong-gateway-mock] Listening on http://0.0.0.0:${port}`);
    console.log(`[kong-gateway-mock] Routing /api/* -> ${vertxUrl}, catch-all -> ${rendererUrl}`);
  });
=======
}

export const server = http.createServer(handleRequest);

export function createHttpsServer(certFile = sslCertPath, keyFile = sslKeyPath) {
  if (!certFile || !keyFile || !fs.existsSync(certFile) || !fs.existsSync(keyFile)) {
    return null;
  }
  return https.createServer({
    cert: fs.readFileSync(certFile),
    key: fs.readFileSync(keyFile)
  }, handleRequest);
}

if (process.env.NODE_ENV !== "test" && process.argv[1] === import.meta.filename) {
  // Periodic active healthcheck for multi-peer targets
  if (vertxTargets.length > 1) {
    setInterval(async () => {
      for (const t of vertxTargets) {
        try {
          const r = await fetch(`${t.url}/internal/health/ready`, { signal: AbortSignal.timeout(1000) });
          t.healthy = r.ok;
          if (r.ok) t.failures = 0;
        } catch {
          t.healthy = false;
        }
      }
    }, 1000).unref();
  }
  server.listen(port, "0.0.0.0", () => {
    console.log(`[kong-gateway-mock] HTTP listening on http://0.0.0.0:${port}`);
    console.log(`[kong-gateway-mock] Routing /api/* -> ${vertxTargets.map((t) => t.url).join(", ")}, catch-all -> ${rendererUrl}`);
  });
  const httpsServer = createHttpsServer();
  if (httpsServer) {
    httpsServer.listen(httpsPort, "0.0.0.0", () => {
      console.log(`[kong-gateway-mock] HTTPS listening on https://0.0.0.0:${httpsPort}`);
    });
  }
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
}
