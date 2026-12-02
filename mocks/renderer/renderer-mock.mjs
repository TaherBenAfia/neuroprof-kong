#!/usr/bin/env node
/**
 * mocks/renderer/renderer-mock.mjs — Realistic mock upstream for the Renderer service.
 *
 * Implements:
 * - Direct upstream for Kong renderer catch-all routes (port 3000)
 * - Healthcheck: GET /health
 * - Serves NaruProf student frontend and testing dashboard fixtures on / and /apiary
 * - Fault injection controls
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MockFaultController } from "../common/mock-control.mjs";

const port = Number(process.env.RENDERER_PORT || process.env.PORT || 3000);
const faultController = new MockFaultController("renderer-mock");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const staticDir = path.resolve(__dirname, "..", "..", "stubs", "renderer");

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon"
};

export const server = http.createServer(async (req, res) => {
  const start = Date.now();
  const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);

  // Fault injection interception
  if (await faultController.handleFault(req, res)) {
    return;
  }

  // Health endpoint
  if (url.pathname === "/health" || url.pathname === "/internal/health/live" || url.pathname === "/internal/health/ready") {
    faultController.logRequest(req, 200, Date.now() - start);
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Mock-Service": "renderer-mock"
    });
    return res.end(JSON.stringify({ status: "UP", service: "renderer-mock", view: "ready" }));
  }

  // Routing / and /apiary to the app fixture
  let filePath = path.join(staticDir, "app.html");
  if (url.pathname === "/" || url.pathname === "/apiary") {
    filePath = path.join(staticDir, "app.html");
  } else {
    const candidate = path.join(staticDir, path.basename(url.pathname));
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      filePath = candidate;
    }
  }

  if (fs.existsSync(filePath)) {
    const ext = path.extname(filePath);
    const contentType = contentTypes[ext] || "text/plain";
    const data = fs.readFileSync(filePath);
    faultController.logRequest(req, 200, Date.now() - start);
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-cache",
      "X-Mock-Service": "renderer-mock"
    });
    return res.end(data);
  }

  faultController.logRequest(req, 404, Date.now() - start);
  res.writeHead(404, {
    "Content-Type": "application/json",
    "X-Mock-Service": "renderer-mock"
  });
  res.end(JSON.stringify({ code: "not_found", service: "renderer-mock" }));
});

if (process.env.NODE_ENV !== "test" && process.argv[1] === import.meta.filename) {
  server.listen(port, "0.0.0.0", () => {
    console.log(`[renderer-mock] Listening on http://0.0.0.0:${port}`);
  });
}
