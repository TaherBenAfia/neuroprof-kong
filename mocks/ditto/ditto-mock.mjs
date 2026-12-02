#!/usr/bin/env node
/**
 * mocks/ditto/ditto-mock.mjs — Realistic mock upstream for Eclipse Ditto digital twin service.
 *
 * Implements:
 * - Private Servlet contract from integration-v1.md §3/§5.2:
 *   GET /internal/v1/profiles/{profileId}/summary
 * - Native Ditto endpoints: /api/2/things/{thingId}, /api/2/policies/{policyId}
 * - Strict auth validation: requires VERTX_TO_TWIN_TOKEN
 * - Exact schema response with stringified numeric counters
 * - Deterministic fault injection: missing twins (404), twin unavailable (503), competing twins (409)
 * - Healthchecks: /health, /internal/health/ready
 */
import http from "node:http";
import { MockFaultController } from "../common/mock-control.mjs";

const port = Number(process.env.DITTO_PORT || process.env.TWIN_PORT || process.env.PORT || 8083);
const expectedToken = process.env.VERTX_TO_TWIN_TOKEN || null;
const faultController = new MockFaultController("ditto-mock");

// In-memory twin state store
const twinStore = new Map([
  ["f7933216-20db-49cb-90e0-3a9d5396966d", {
    profileId: "f7933216-20db-49cb-90e0-3a9d5396966d",
    sequence: "3",
    teachingSessions: "1",
    practiceSessions: "1",
    propositions: "2",
    reasoningChains: "1"
  }]
]);

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Mock-Service": "ditto-mock",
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

  // Health and readiness endpoints
  if (url.pathname === "/health" || url.pathname === "/internal/health/ready" || url.pathname === "/internal/health/live") {
    faultController.logRequest(req, 200, Date.now() - start);
    return json(res, 200, {
      status: "UP",
      service: "ditto-mock",
      projection: "connected",
      storage: "ready"
    });
  }

  // Verify internal Vert.x-to-Twin token if configured
  if (expectedToken) {
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${expectedToken}`) {
      faultController.logRequest(req, 401, Date.now() - start);
      return json(res, 401, { code: "twin_unauthorized", error: "Missing or invalid VERTX_TO_TWIN_TOKEN" });
    }
  }

  // Twin Profile Summary Contract: GET /internal/v1/profiles/{profileId}/summary
  const summaryMatch = url.pathname.match(/^\/internal\/v1\/profiles\/([^/]+)\/summary$/);
  if (summaryMatch && req.method === "GET") {
    const profileId = summaryMatch[1];

    if (profileId === "missing" || profileId === "deleted") {
      faultController.logRequest(req, 404, Date.now() - start);
      return json(res, 404, { code: "twin_missing", error: "Twin not found or confirmed tombstone" });
    }

    if (profileId === "unavailable") {
      faultController.logRequest(req, 503, Date.now() - start);
      return json(res, 503, { code: "twin_unavailable", error: "Ditto backend unreachable" });
    }

    // Retrieve or generate standard initial twin state
    let twin = twinStore.get(profileId);
    if (!twin) {
      twin = {
        profileId,
        sequence: "1",
        teachingSessions: "1",
        practiceSessions: "0",
        propositions: "0",
        reasoningChains: "0"
      };
      twinStore.set(profileId, twin);
    }

    faultController.logRequest(req, 200, Date.now() - start);
    return json(res, 200, twin);
  }

  // Native Ditto API: /api/2/things/{thingId}
  const thingMatch = url.pathname.match(/^\/api\/2\/things\/([^/]+)$/);
  if (thingMatch) {
    const thingId = thingMatch[1];
    if (req.method === "GET") {
      faultController.logRequest(req, 200, Date.now() - start);
      return json(res, 200, {
        thingId,
        policyId: "naruprof.default:policy",
        attributes: { model: "naru-eeg-v1", calibrated: true },
        features: { learningState: { properties: { revision: 3 } } }
      });
    }
    if (req.method === "PUT") {
      // Test competing-twin scenario
      if (req.headers["if-match"] === '"0"') {
        faultController.logRequest(req, 409, Date.now() - start);
        return json(res, 409, { code: "ditto_conflict", error: "Competing revision detected" });
      }
      faultController.logRequest(req, 204, Date.now() - start);
      res.writeHead(204, { "X-Mock-Service": "ditto-mock" });
      return res.end();
    }
  }

  faultController.logRequest(req, 200, Date.now() - start);
  return json(res, 200, {
    service: "ditto-mock",
    path: url.pathname,
    method: req.method
  });
});

if (process.env.NODE_ENV !== "test" && process.argv[1] === import.meta.filename) {
  server.listen(port, "0.0.0.0", () => {
    console.log(`[ditto-mock] Listening on http://0.0.0.0:${port}`);
  });
}
