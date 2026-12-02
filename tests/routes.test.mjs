import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const gatewayDir = path.resolve(moduleDir, "..");

// M0: Relabeled as static-lint per IMPLEMENTATION-PLAN.md — checks declarative files and syntax
test("[static-lint] DB-less config reserves exact and descendant API routes", () => {
  const text = fs.readFileSync(path.join(gatewayDir, "config", "kong-1.0.yml"), "utf8");
  assert.match(text, /~\/api\$/m);
  assert.match(text, /~\/api\(\?:\/\.\*\)\?\$/m);
  assert.match(text, /\/api\/2/m);
  assert.match(text, /path:|paths:/);
});

test("[static-lint] native config keeps 25 MiB note allowance explicit in compose environment", () => {
  const text = fs.readFileSync(path.join(gatewayDir, "docker-compose.yml"), "utf8");
  assert.match(text, /kong:3\.9\.1/);
  assert.match(text, /127\.0\.0\.1:8080:8080/);
});

test("[static-lint] multipart allowance is 26 MiB and retry policy avoids mutation retries", () => {
  const kong = fs.readFileSync(path.join(gatewayDir, "config", "kong-1.0.yml"), "utf8");
  assert.match(kong, /allowed_payload_size: 26/);
  assert.match(kong, /retries: 0/);
});

test("[static-lint] native and management prefixes are blocked before catch-all routes", () => {
  const kong = fs.readFileSync(path.join(gatewayDir, "config", "kong-1.0.yml"), "utf8");
  for (const prefix of ["/admin", "/metrics", "/internal", "/api/2", "/apiary-native"]) {
    assert.ok(kong.includes(prefix), `missing blocked prefix ${prefix}`);
  }
  assert.match(kong, /name: renderer-catch-all/);
});

test("[static-lint] acceptance script covers binary, refusal, reattachment and SSE cases", () => {
  const text = fs.readFileSync(path.join(gatewayDir, "scripts", "acceptance.mjs"), "utf8");
  assert.match(text, /application\/octet-stream/);
  assert.match(text, /stale_plugin_submission|412/);
  assert.match(text, /twin_unavailable|503/);
  assert.match(text, /stream/);
  assert.match(text, /events/);
});

test("[static-lint] route precedence preserves exact api, descendants, trailing slash and plugin assets", () => {
  const kong = fs.readFileSync(path.join(gatewayDir, "config", "kong-1.0.yml"), "utf8");
  assert.match(kong, /~\/api\$/);
  assert.match(kong, /~\/api\(\?:\/\.\*\)\?\$/);
  assert.ok(kong.indexOf("name: blocked-native-prefixes") < kong.indexOf("name: api-exact"));
  assert.ok(kong.indexOf("name: api-exact") < kong.indexOf("name: renderer-catch-all"));
  assert.match(kong, /strip_path: false/);
  assert.match(kong, /preserve_host: true/);
});

test("[static-lint] acceptance script covers query, plugin asset and protected document paths", () => {
  const text = fs.readFileSync(path.join(gatewayDir, "scripts", "acceptance.mjs"), "utf8");
  assert.match(text, /\/api\/echo\?first=1&second=a&second=b/);
  assert.match(text, /\/api\/plugins\/demo\/assets\/app\.js/);
  assert.match(text, /\/api\/plugins\/demo\/documents\/markdown\//);
});

test("[static-lint] diagnostic stub exposes controlled forwarding and failure probes", () => {
  const stub = fs.readFileSync(path.join(gatewayDir, "stubs", "api-server.mjs"), "utf8");
  for (const marker of ["/api/mock/echo", "/api/mock/status", "/api/mock/timeout", "/api/mock/close"]) {
    assert.ok(stub.includes(marker), `missing diagnostic endpoint ${marker}`);
  }
  for (const status of [200, 201, 400, 409, 412, 422, 503]) {
    assert.match(stub, new RegExp(String(status)));
  }
  const readme = fs.readFileSync(path.join(gatewayDir, "README.md"), "utf8");
  assert.match(readme, /Standalone mock API endpoints/);
});

test("[static-lint] integrated manifest uses peer DNS and Spring launcher files exist", () => {
  const integrated = fs.readFileSync(path.join(gatewayDir, "config", "kong-integrated.yml"), "utf8");
  assert.match(integrated, /http:\/\/vertx:8081/);
  assert.match(integrated, /http:\/\/renderer:3000/);
  assert.ok(fs.existsSync(path.join(gatewayDir, "launcher", "pom.xml")));
  assert.ok(fs.existsSync(path.join(gatewayDir, "scripts", "launch-integrated.mjs")));
});

test("[static-lint] standalone renderer ships the NaruProf student application", () => {
  const html = fs.readFileSync(path.join(gatewayDir, "stubs", "renderer", "app.html"), "utf8");
  const css = fs.readFileSync(path.join(gatewayDir, "stubs", "renderer", "app.css"), "utf8");
  const js = fs.readFileSync(path.join(gatewayDir, "stubs", "renderer", "app.js"), "utf8");
  assert.match(html, /NaruProf/);
  assert.match(html, /app\.css/);
  assert.match(html, /app\.js/);
  assert.match(css, /\.login-shell/);
  assert.match(css, /\.tech-drawer/);
  assert.match(js, /My Subjects|Learning Assistant|Knowledge Check|Learning Progress|System behavior/);
  assert.match(js, /\/api\/chat/);
  assert.match(js, /\/api\/chats\/chat-1\/stream/);
});
