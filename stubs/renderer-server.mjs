import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const port = Number(process.env.RENDERER_PORT || 3000);
const fileDir = path.dirname(fileURLToPath(import.meta.url));
const rendererDir = path.join(fileDir, "renderer");
const publicApiBase = process.env.PUBLIC_API_BASE || "";
const apiUrl = process.env.API_URL || "http://127.0.0.1:8081";

const assets = {
  "/app.css": ["text/css; charset=utf-8", path.join(rendererDir, "app.css")],
  "/app.js": ["text/javascript; charset=utf-8", path.join(rendererDir, "app.js")]
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");

  // Health probe
  if (url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ status: "ready" }));
  }

  // Static assets
  const asset = assets[url.pathname];
  if (asset) {
    res.writeHead(200, { "Content-Type": asset[0], "Cache-Control": "no-cache" });
    return fs.createReadStream(asset[1]).pipe(res);
  }

  // Pass-through proxy to API stub when running in standalone development mode without Kong
  if (url.pathname.startsWith("/api/") || url.pathname === "/api") {
    const target = new URL(req.url, apiUrl);
    const proxyReq = http.request(target, {
      method: req.method,
      headers: { ...req.headers, host: target.host },
    }, (proxyRes) => {
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      proxyRes.pipe(res);
    });
    proxyReq.on("error", (err) => {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ code: "api_gateway_unavailable", message: err.message }));
    });
    req.pipe(proxyReq);
    return;
  }

  // F-06b: Support /apiary in renderer stub matching acceptance.mjs expectation
  if (url.pathname === "/" || url.pathname.startsWith("/app") || url.pathname === "/apiary") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    let html = fs.readFileSync(path.join(rendererDir, "app.html"), "utf8");
    html = html.replace("__PUBLIC_API_BASE__", JSON.stringify(publicApiBase));
    return res.end(html);
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ code: "not_found" }));
});

server.listen(port, "0.0.0.0", () => console.log(`NaruProf renderer stub listening on ${port}`));
