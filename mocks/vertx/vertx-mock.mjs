#!/usr/bin/env node
/**
 * mocks/vertx/vertx-mock.mjs — Realistic mock upstream for the Vert.x edge facade.
 *
 * Implements:
 * - Direct upstream for Kong /api/* routes
 * - Gateway trust check: validates GATEWAY_TO_VERTX_TOKEN
 * - Desktop capability verification (timingSafeEqual for >= 64-char secret)
 * - Browser origin and Sec-Fetch-Site security validation
 * - Upstream proxying to NARU (NARU_HTTP_URL) using VERTX_TO_NARU_TOKEN
 * - Upstream proxying to Ditto Twin (TWIN_URL) using VERTX_TO_TWIN_TOKEN
 * - SSE streaming endpoints (/api/events, /api/chats/:id/stream)
 * - Document conversion endpoints with unbuffered streaming headers
 * - Healthchecks (/internal/health/ready, /internal/health/live)
 */
import http from "node:http";
import crypto from "node:crypto";
import { isIP } from "node:net";
import { MockFaultController } from "../common/mock-control.mjs";

const port = Number(process.env.VERTX_PORT || process.env.API_PORT || process.env.PORT || 8081);
<<<<<<< HEAD
=======
const peerId = process.env.VERTX_PEER_ID || "vertx-peer-1";
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
const naruUrl = process.env.NARU_HTTP_URL || "http://127.0.0.1:9090";
const twinUrl = process.env.TWIN_URL || "http://127.0.0.1:8083";
const profileId = process.env.NARUPROF_PROFILE_ID || "f7933216-20db-49cb-90e0-3a9d5396966d";

const gatewayToken = process.env.GATEWAY_TO_VERTX_TOKEN || null;
const naruToken = process.env.VERTX_TO_NARU_TOKEN || null;
const twinToken = process.env.VERTX_TO_TWIN_TOKEN || null;
const desktopSecret = process.env.LH_DESKTOP_API_SECRET || null;
const publicOrigin = process.env.PUBLIC_ORIGIN || "http://127.0.0.1:8080";

const faultController = new MockFaultController("vertx-mock");
const settledChats = new Set();
let acceptedPosts = 0;

function browserOnlyMode() {
  return process.env.LH_DESKTOP_SERVER !== "1" && !desktopSecret;
}

function desktopAPIAuthorized(headers) {
  if (browserOnlyMode()) return true;
  if (!desktopSecret || desktopSecret.length < 64) return false;
  const supplied = headers["x-learnharness-desktop"];
  if (!supplied) return false;
  const actual = Buffer.from(supplied);
  const wanted = Buffer.from(desktopSecret);
  return actual.length === wanted.length && crypto.timingSafeEqual(actual, wanted);
}

function browserHostAllowed(host) {
  if (!host) return false;
  let hostname;
  try {
    hostname = new URL(`http://${host}`).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (hostname === "localhost" || hostname.endsWith(".localhost")) return true;
  if (isIP(hostname.replace(/^\[|\]$/g, "")) !== 0) return true;
  const allowed = (process.env.LH_ALLOWED_HOSTS ?? "")
    .split(",")
    .map(name => name.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(hostname);
}

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function checkApiAccess(req) {
  const origin = req.headers.origin;
  const site = req.headers["sec-fetch-site"];
  const localOrigins = new Set([
    publicOrigin,
    "http://127.0.0.1:8080",
    "http://localhost:8080",
    "http://127.0.0.1:3000",
    "http://localhost:3000",
    "http://127.0.0.1:8081",
    "http://localhost:8081"
  ]);

  // 1. Always enforce browser security restrictions on cross-site mutations
  if (!READ_METHODS.has(req.method.toUpperCase())) {
    if ((site && site !== "same-origin" && site !== "same-site") || (origin && !localOrigins.has(origin))) {
      return { status: 403, body: { code: "cross_site_refused" } };
    }
  }

  // 2. Read methods or local browser session are allowed
  const isLocalBrowser = (origin && localOrigins.has(origin)) || site === "same-origin" || site === "same-site";
  if (READ_METHODS.has(req.method.toUpperCase()) || isLocalBrowser || browserOnlyMode()) {
    const host = req.headers["x-forwarded-host"] || req.headers.host;
    if (!browserHostAllowed(host)) {
      return { status: 403, body: { code: "host_not_allowed" } };
    }
    return null;
  }

  // 3. Desktop app capability check
  if (!desktopAPIAuthorized(req.headers)) {
    return { status: 403, body: { code: "desktop_access_required" } };
  }
  return null;
}

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Mock-Service": "vertx-mock",
    ...headers
  });
  res.end(JSON.stringify(body));
};

export const server = http.createServer(async (req, res) => {
<<<<<<< HEAD
=======
  res.setHeader("X-Backend-Peer", peerId);
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
  const start = Date.now();
  const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);

  // CORS Preflight
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS, HEAD",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Request-ID, X-LearnHarness-Desktop",
      "Access-Control-Max-Age": "86400",
      "X-Mock-Service": "vertx-mock"
    });
    return res.end();
  }

  // Intercept Fault Injection
  if (await faultController.handleFault(req, res)) {
    return;
  }

  // Health and Readiness
  if (url.pathname === "/internal/health/live" || url.pathname === "/internal/health/ready" || url.pathname === "/health") {
    faultController.logRequest(req, 200, Date.now() - start);
    return json(res, 200, {
      status: "UP",
      service: "vertx-mock",
      listener: "active",
      routesInstalled: true
    });
  }

  // Edge Security: Reject un-prefixed non-API paths
  if (!url.pathname.startsWith("/api")) {
    faultController.logRequest(req, 404, Date.now() - start);
    return json(res, 404, { code: "not_found" });
  }

  // Edge Security: Native and management prefixes must not be serviced
  if (url.pathname === "/api/2" || url.pathname.startsWith("/api/2/") || url.pathname === "/apiary-native") {
    faultController.logRequest(req, 404, Date.now() - start);
    return json(res, 404, { code: "native_path_blocked" });
  }

  // Gateway-to-Vert.x Authentication
  if (gatewayToken) {
    if (req.headers.authorization !== `Bearer ${gatewayToken}`) {
      faultController.logRequest(req, 403, Date.now() - start);
      return json(res, 403, { code: "gateway_auth_required" });
    }
  }

  // Access validation (Browser Origin vs Desktop Capability)
  const refusal = checkApiAccess(req);
  if (refusal) {
    faultController.logRequest(req, refusal.status, Date.now() - start);
    return json(res, refusal.status, refusal.body);
  }

  // --- Digital Twin Facade Route: /api/naruprof/twin/summary ---
  if (url.pathname === "/api/naruprof/twin/summary" && req.method === "GET") {
    try {
      const twinTarget = `${twinUrl}/internal/v1/profiles/${profileId}/summary`;
      const twinHeaders = {};
      if (twinToken) twinHeaders["Authorization"] = `Bearer ${twinToken}`;
      if (req.headers["x-request-id"]) twinHeaders["X-Request-ID"] = req.headers["x-request-id"];

      const twinRes = await fetch(twinTarget, { headers: twinHeaders });
      const twinData = await twinRes.text();
      let parsed = twinData;
      try { parsed = JSON.parse(twinData); } catch {}

      faultController.logRequest(req, twinRes.status, Date.now() - start);
      res.writeHead(twinRes.status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Mock-Service": "vertx-mock",
        "X-Upstream-Backend": "ditto-mock"
      });
      return res.end(typeof parsed === "string" ? parsed : JSON.stringify(parsed));
    } catch (err) {
      faultController.logRequest(req, 503, Date.now() - start);
      return json(res, 503, { code: "twin_unavailable", error: "Failed to connect to Ditto upstream" }, {
        "X-Upstream-Backend": "ditto-mock"
      });
    }
  }

  // --- SSE Event Stream: /api/events ---
  if (url.pathname === "/api/events" && req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      "X-Mock-Service": "vertx-mock"
    });
    res.write(`event: activity\ndata: {"status":"idle"}\n\n`);
    const heartbeatMs = Number(url.searchParams.get("heartbeat_ms")) || 25000;
    const heartbeat = setInterval(() => res.write(": ping\n\n"), heartbeatMs);
    req.on("close", () => clearInterval(heartbeat));
    faultController.logRequest(req, 200, Date.now() - start);
    return;
  }

  // --- SSE Chat Turn Stream: /api/chats/:id/stream ---
  const chatStreamMatch = url.pathname.match(/^\/api\/chats\/([^/]+)\/stream$/);
  if (chatStreamMatch && req.method === "GET") {
    const chatId = chatStreamMatch[1];
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      "X-Mock-Service": "vertx-mock"
    });

    const isReattach = url.searchParams.has("reattach") ||
      Boolean(req.headers["last-event-id"]) ||
      settledChats.has(chatId);

    if (isReattach) {
      res.write(`event: turn-settled\ndata: {"chatId":"${chatId}","status":"settled"}\n\n`);
      res.write("data: [DONE]\n\n");
      faultController.logRequest(req, 200, Date.now() - start);
      return res.end();
    }

    res.write(`event: message_update\ndata: {"slot":0,"text":"Why"}\n\n`);
    const t1 = setTimeout(() => {
      res.write(`event: message_update\ndata: {"slot":0,"text":"Why is 1/2 equal to 2/4?"}\n\n`);
    }, 50);
    const t2 = setTimeout(() => {
      res.write("data: [DONE]\n\n");
      settledChats.add(chatId);
      res.end();
      faultController.logRequest(req, 200, Date.now() - start);
    }, 100);

    req.on("close", () => {
      clearTimeout(t1);
      clearTimeout(t2);
    });
    return;
  }

  // --- Plugin Static Assets: /api/plugins/:id/assets/* ---
  if (/^\/api\/plugins\/[^/]+\/assets\/.*$/.test(url.pathname) && req.method === "GET") {
    faultController.logRequest(req, 200, Date.now() - start);
    res.writeHead(200, {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=60",
      "X-Mock-Service": "vertx-mock"
    });
    return res.end("export const demo = true;\n");
  }

  // --- Document Markdown Conversion: /api/plugins/:id/documents/markdown ---
  if (/^\/api\/plugins\/[^/]+\/documents\/markdown\/?$/.test(url.pathname)) {
    if (req.method === "GET" || req.method === "HEAD") {
      res.writeHead(200, {
        "Content-Type": "text/markdown",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
        "X-Mock-Service": "vertx-mock"
      });
      faultController.logRequest(req, 200, Date.now() - start);
      return res.end(req.method === "HEAD" ? undefined : "# Protected document\n");
    }
    if (req.method === "POST") {
      for await (const _ of req) {}
      res.writeHead(200, {
        "Content-Type": "text/markdown",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
        "X-Mock-Service": "vertx-mock"
      });
      faultController.logRequest(req, 200, Date.now() - start);
      return res.end("# Converted document\n");
    }
  }

  // --- Diagnostic Probes ---
  if (url.pathname === "/api/mock/echo" || url.pathname === "/api/echo") {
    let body = "";
    for await (const chunk of req) body += chunk;
    faultController.logRequest(req, 200, Date.now() - start);
    return json(res, 200, {
      method: req.method,
      path: url.pathname,
      contentType: req.headers["content-type"],
      query: Object.fromEntries(url.searchParams),
      body,
      headers: req.headers
    });
  }

  if (url.pathname === "/api/mock/status") {
    const code = Number(url.searchParams.get("code") || 200);
    faultController.logRequest(req, code, Date.now() - start);
    return json(res, code, { code: `mock_${code}`, status: code });
  }

  if (url.pathname === "/api/mock/close") {
    for await (const _ of req) {}
    acceptedPosts++;
    faultController.logRequest(req, 0, Date.now() - start);
    req.socket.destroy();
    return;
  }

  if (url.pathname === "/api/test/accepted-posts") {
    faultController.logRequest(req, 200, Date.now() - start);
    return json(res, 200, { acceptedPosts });
  }

  if (url.pathname === "/api/config-unavailable") {
    faultController.logRequest(req, 503, Date.now() - start);
    return json(res, 503, { code: "models_not_configured" });
  }

  // --- Proxy to NARU for Learning APIs ---
  // Forward /api/chats, /api/chat, /api/graph/import, etc.
  try {
    const naruTarget = `${naruUrl}${req.url}`;
    const naruHeaders = { ...req.headers };
    if (naruToken) naruHeaders["authorization"] = `Bearer ${naruToken}`;
    delete naruHeaders["host"];

    let bodyBuffers = [];
    for await (const chunk of req) bodyBuffers.push(chunk);
    const bodyPayload = Buffer.concat(bodyBuffers);

    const naruRes = await fetch(naruTarget, {
      method: req.method,
      headers: naruHeaders,
      body: ["GET", "HEAD"].includes(req.method) ? undefined : bodyPayload
    });

    const naruData = await naruRes.arrayBuffer();
    if (naruRes.ok && url.pathname === "/api/chat") acceptedPosts++;
    const responseHeaders = {};
    for (const [k, v] of naruRes.headers.entries()) {
      if (!k.startsWith("content-encoding") && !k.startsWith("transfer-encoding")) {
        responseHeaders[k] = v;
      }
    }
    responseHeaders["X-Mock-Service"] = "vertx-mock";
    responseHeaders["X-Upstream-Backend"] = "naru-mock";

    res.writeHead(naruRes.status, responseHeaders);
    res.end(Buffer.from(naruData));
    faultController.logRequest(req, naruRes.status, Date.now() - start);
    return;
  } catch (err) {
    faultController.logRequest(req, 503, Date.now() - start);
    return json(res, 503, { code: "naru_unavailable", error: "Failed to connect to NARU upstream: " + err.message }, {
      "X-Upstream-Backend": "naru-mock"
    });
  }
});

if (process.env.NODE_ENV !== "test" && process.argv[1] === import.meta.filename) {
  server.listen(port, "0.0.0.0", () => {
    console.log(`[vertx-mock] Listening on http://0.0.0.0:${port}`);
  });
}
