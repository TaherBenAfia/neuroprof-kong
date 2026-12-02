import http from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

const port = Number(process.env.API_PORT || 8081);
<<<<<<< HEAD
=======
const peerId = process.env.VERTX_PEER_ID || "vertx-peer-1";
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
const publicOrigin = process.env.PUBLIC_ORIGIN || "http://127.0.0.1:8080";
let acceptedPosts = 0;
const diagnosticStatuses = new Set([200, 201, 400, 409, 412, 422, 503]);
const settledChats = new Set();

// F-06b: Mirror desktop-access.ts semantics exactly
function browserOnlyMode() {
  return process.env.LH_DESKTOP_SERVER !== "1" && !process.env.LH_DESKTOP_API_SECRET;
}

function desktopAPIAuthorized(headers) {
  const expected = process.env.LH_DESKTOP_API_SECRET;
  if (browserOnlyMode()) return true;
  if (!expected || expected.length < 64) return false;
  const supplied = headers["x-learnharness-desktop"];
  if (!supplied) return false;
  const actual = Buffer.from(supplied);
  const wanted = Buffer.from(expected);
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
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

function subscriptionRequestOrigin(req) {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    const host = req.headers.host || req.headers["x-forwarded-host"] || url.host;
    const proto = req.headers["x-forwarded-proto"] || "http";
    const addressed = new URL(`${proto}://${host}`);
    return addressed.origin;
  } catch {
    return null;
  }
}

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function browserAPIRefusal(req) {
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (!browserHostAllowed(host)) {
    return { status: 403, body: { code: "host_not_allowed" } };
  }
  if (READ_METHODS.has(req.method.toUpperCase())) return null;
  const site = req.headers["sec-fetch-site"];
  const origin = req.headers.origin;
  const allowedOrigin = subscriptionRequestOrigin(req) || publicOrigin;
  const localOrigins = new Set([
    allowedOrigin,
    publicOrigin,
    "http://127.0.0.1:8080",
    "http://localhost:8080",
    "http://127.0.0.1:3000",
    "http://localhost:3000",
    "http://127.0.0.1:8081",
    "http://localhost:8081"
  ]);
  if ((site && site !== "same-origin" && site !== "same-site") || (origin && !localOrigins.has(origin))) {
    return { status: 403, body: { code: "cross_site_refused" } };
  }
  return null;
}

function checkApiAccess(req) {
  if (browserOnlyMode()) {
    return browserAPIRefusal(req);
  }
  if (!desktopAPIAuthorized(req.headers)) {
    return { status: 403, body: { code: "desktop_access_required" } };
  }
  return null;
}

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS, HEAD",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Request-ID, X-LearnHarness-Desktop",
    ...headers
  });
  res.end(JSON.stringify(body));
};

const server = http.createServer(async (req, res) => {
<<<<<<< HEAD
=======
  res.setHeader("X-Backend-Peer", peerId);
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
  // CORS Preflight
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS, HEAD",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Request-ID, X-LearnHarness-Desktop",
      "Access-Control-Max-Age": "86400"
    });
    return res.end();
  }

  if (req.url === "/internal/health/live") return json(res, 200, { status: "live" });
  if (req.url === "/internal/health/ready") return json(res, 200, { status: "ready" });
  if (!req.url?.startsWith("/api")) return json(res, 404, { code: "not_found" });
  if (req.url === "/api/2" || req.url?.startsWith("/api/2/") || req.url === "/apiary-native") {
    return json(res, 404, { code: "native_path_blocked" });
  }

  const expected = process.env.GATEWAY_TO_VERTX_TOKEN;
  if (expected && req.headers.authorization !== `Bearer ${expected}`) {
    return json(res, 403, { code: "gateway_auth_required" });
  }

  // F-06b: Exact desktop-access refusal logic
  const refusal = checkApiAccess(req);
  if (refusal) {
    return json(res, refusal.status, refusal.body);
  }

  const url = new URL(req.url, "http://127.0.0.1");

  if (url.pathname === "/api/mock/echo") {
    let body = "";
    for await (const chunk of req) body += chunk;
    return json(res, 200, {
      method: req.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      body,
      contentType: req.headers["content-type"] || null,
      headers: req.headers
    });
  }

  if (url.pathname === "/api/mock/status") {
    const status = Number(url.searchParams.get("code"));
    if (!diagnosticStatuses.has(status)) {
      return json(res, 400, { code: "unsupported_mock_status", allowed: [...diagnosticStatuses] });
    }
    return json(res, status, { code: `mock_${status}`, status });
  }

  if (url.pathname === "/api/mock/timeout") {
    const delay = Math.min(Math.max(Number(url.searchParams.get("ms") || 1000), 0), 300000);
    await new Promise(resolve => setTimeout(resolve, delay));
    return json(res, 200, { code: "mock_timeout_complete", delayMs: delay });
  }

  if (url.pathname === "/api/mock/close") {
    for await (const _ of req) {}
    acceptedPosts++;
    req.socket.destroy();
    return;
  }

  if (url.pathname === "/api/plugins/demo/assets/app.js" && req.method === "GET") {
    const asset = "export const demo = true;\n";
    res.writeHead(200, { "Content-Type": "application/javascript", "Cache-Control": "public, max-age=60" });
    res.end(asset);
    return;
  }

  if (/^\/api\/plugins\/[^/]+\/documents\/markdown\/?$/.test(url.pathname)) {
    if (req.method === "OPTIONS") return json(res, 204, null);
    if (req.method === "GET" || req.method === "HEAD") {
      res.writeHead(200, { "Content-Type": "text/markdown", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
      return res.end(req.method === "HEAD" ? undefined : "# Protected document\n");
    }
    if (req.method === "POST") {
      for await (const _ of req) {}
      res.writeHead(200, { "Content-Type": "text/markdown", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
      res.end("# Converted document\n");
      return;
    }
  }

  if (url.pathname === "/api/echo" && req.method === "GET") {
    return json(res, 200, { path: url.pathname, query: Object.fromEntries(url.searchParams), host: req.headers.host, headers: req.headers });
  }

  if (url.pathname === "/api/test/accepted-posts" && req.method === "GET") {
    return json(res, 200, { acceptedPosts });
  }

  if (url.pathname === "/api/chats/assets/binary" && req.method === "GET") {
    const bytes = Buffer.from([0, 1, 2, 3, 255]);
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": bytes.length, "Cache-Control": "no-store" });
    res.end(bytes);
    return;
  }

  if (url.pathname === "/api/chats/stale" && req.method === "POST") {
    return json(res, 412, { code: "stale_plugin_submission" });
  }

  if (url.pathname === "/api/config-unavailable" && req.method === "GET") {
    return json(res, 503, { code: "models_not_configured" });
  }

  if (url.pathname === "/api/chat" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    if (body.includes('"text":"Overlap"')) {
      return json(res, 409, { code: "overlapping_turn" });
    }
    acceptedPosts++;
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ ok: true, acceptedPosts }));
    return;
  }

  if (url.pathname === "/api/chats" && req.method === "POST") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    let parsed = {};
    try { parsed = JSON.parse(raw); } catch {}
    return json(res, 200, { id: "chat-" + randomUUID().slice(0, 8), title: parsed.title || "Fractions" });
  }

  if (url.pathname === "/api/events" && req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no"
    });
    res.write(`event: activity\ndata: {"status":"idle"}\n\n`);
    const heartbeatIntervalMs = Number(url.searchParams.get("heartbeat_ms")) || 25000;
    const heartbeat = setInterval(() => res.write(": ping\n\n"), heartbeatIntervalMs);
    req.on("close", () => clearInterval(heartbeat));
    return;
  }

  const streamMatch = url.pathname.match(/^\/api\/chats\/([^/]+)\/stream$/);
  if (streamMatch && req.method === "GET") {
    const chatId = streamMatch[1];
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no"
    });

    const isReattach = url.searchParams.has("reattach") ||
      Boolean(req.headers["last-event-id"]) ||
      settledChats.has(chatId);

    if (isReattach) {
      res.write(`event: turn-settled\ndata: {"chatId":"${chatId}","status":"settled"}\n\n`);
      res.write("data: [DONE]\n\n");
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
    }, 100);

    req.on("close", () => {
      clearTimeout(t1);
      clearTimeout(t2);
    });
    return;
  }

  if (url.pathname === "/api/graph/import" && req.method === "POST") {
    let size = 0;
    for await (const chunk of req) size += chunk.length;
    if (size > 26 * 1024 * 1024) {
      return json(res, 413, { results: [], error: "Import request is too large" });
    }
    return json(res, 200, { results: [{ ok: true, requestIndex: 0, outcome: "completed", bytes: size }] });
  }

  if (url.pathname === "/api/activity/abort" && req.method === "POST") {
    return json(res, 409, { code: "overlapping_turn" });
  }

  if (url.pathname === "/api/naruprof/twin/summary" && req.method === "GET") {
    return json(res, 503, { code: "twin_unavailable" });
  }

  return json(res, 200, { path: url.pathname, method: req.method, query: Object.fromEntries(url.searchParams) });
});

server.listen(port, "0.0.0.0", () => console.log(`NaruProf API stub listening on ${port}`));
