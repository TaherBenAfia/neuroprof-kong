#!/usr/bin/env node
/**
 * mocks/naru/naru-mock.mjs — Realistic mock upstream for the NARU cognitive/learning service.
 *
 * Implements:
 * - Private Spring MVC/Servlet facade contract from integration-v1.md
 * - Authorization validation: requires VERTX_TO_NARU_TOKEN
 * - Endpoints: /api/chats, /api/chat, /api/graph/import, /api/chats/stale, binary assets
 * - Healthchecks: /health, /internal/health/ready, /internal/health/live
 * - Integrated MockFaultController for failure injection
 */
import http from "node:http";
import crypto from "node:crypto";
import { MockFaultController } from "../common/mock-control.mjs";

const port = Number(process.env.NARU_PORT || process.env.PORT || 9090);
const expectedToken = process.env.VERTX_TO_NARU_TOKEN || null;
const faultController = new MockFaultController("naru-mock");
let acceptedPosts = 0;

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Mock-Service": "naru-mock",
    ...headers
  });
  res.end(JSON.stringify(body));
};

export const server = http.createServer(async (req, res) => {
  const start = Date.now();
  const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);

  // Fault injection interception
  if (await faultController.handleFault(req, res)) {
    return;
  }

  // Health and liveness endpoints (private management surfaces)
  if (url.pathname === "/health" || url.pathname === "/internal/health/ready" || url.pathname === "/internal/health/live") {
    faultController.logRequest(req, 200, Date.now() - start);
    return json(res, 200, {
      status: "UP",
      service: "naru-mock",
      storage: "initialized",
      runtime: "ready"
    });
  }

  // Verify internal Vert.x-to-NARU token if configured
  if (expectedToken) {
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${expectedToken}`) {
      faultController.logRequest(req, 401, Date.now() - start);
      return json(res, 401, { code: "naru_unauthorized", error: "Missing or invalid VERTX_TO_NARU_TOKEN" });
    }
  }

  // Diagnostics: accepted posts counter
  if (url.pathname === "/api/test/accepted-posts" && req.method === "GET") {
    faultController.logRequest(req, 200, Date.now() - start);
    return json(res, 200, { acceptedPosts });
  }

  // Create Chat session
  if (url.pathname === "/api/chats" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    let parsed = {};
    try { parsed = JSON.parse(body); } catch {}
    const id = "chat-" + crypto.randomUUID().slice(0, 8);
    const title = parsed.title || "Teaching Session";
    const kind = parsed.kind || "teaching";
    faultController.logRequest(req, 200, Date.now() - start);
    return json(res, 200, { id, title, kind, activeTurn: null });
  }

  // Submit Chat Turn
  if (url.pathname === "/api/chat" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    if (body.includes('"Overlap"') || body.includes('"text":"Overlap"')) {
      faultController.logRequest(req, 409, Date.now() - start);
      return json(res, 409, { code: "overlapping_turn", message: "Concurrent turn in progress" });
    }
    acceptedPosts++;
    faultController.logRequest(req, 200, Date.now() - start);
    return json(res, 200, { ok: true, acceptedPosts, turnId: "turn-" + Date.now() });
  }

  // Stale plugin submission
  if (url.pathname === "/api/chats/stale" && req.method === "POST") {
    faultController.logRequest(req, 412, Date.now() - start);
    return json(res, 412, { code: "stale_plugin_submission", message: "Plugin version mismatch" });
  }

  // Binary asset endpoint
  if (url.pathname === "/api/chats/assets/binary" && req.method === "GET") {
    const bytes = Buffer.from([0, 1, 2, 3, 255]);
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": bytes.length,
      "Cache-Control": "no-store",
      "X-Mock-Service": "naru-mock"
    });
    faultController.logRequest(req, 200, Date.now() - start);
    return res.end(bytes);
  }

  // Multipart Graph Import
  if (url.pathname === "/api/graph/import" && req.method === "POST") {
    let size = 0;
    for await (const chunk of req) size += chunk.length;
    // 26 MiB limit check
    if (size > 26 * 1024 * 1024) {
      faultController.logRequest(req, 413, Date.now() - start);
      return json(res, 413, { results: [], error: "Import request is too large" });
    }
    faultController.logRequest(req, 200, Date.now() - start);
    return json(res, 200, {
      results: [{ ok: true, requestIndex: 0, outcome: "completed", bytes: size }]
    });
  }

  // Echo endpoint
  if (url.pathname === "/api/echo") {
    let body = "";
    for await (const chunk of req) body += chunk;
    faultController.logRequest(req, 200, Date.now() - start);
    return json(res, 200, {
      path: url.pathname,
      method: req.method,
      query: Object.fromEntries(url.searchParams),
      body,
      headers: req.headers
    });
  }

  // Fallback for unhandled NARU routes
  faultController.logRequest(req, 200, Date.now() - start);
  return json(res, 200, {
    service: "naru-mock",
    path: url.pathname,
    method: req.method,
    query: Object.fromEntries(url.searchParams)
  });
});

if (process.env.NODE_ENV !== "test" && process.argv[1] === import.meta.filename) {
  server.listen(port, "0.0.0.0", () => {
    console.log(`[naru-mock] Listening on http://0.0.0.0:${port}`);
  });
}
