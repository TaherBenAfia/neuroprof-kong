import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const gatewayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const certPath = path.join(gatewayDir, "certs", "kong.crt");
const keyPath = path.join(gatewayDir, "certs", "kong.key");

test("Behavioral: Kong-native HTTPS termination, multi-node independence, and config consistency (Tests D, E, F)", async (t) => {
  const peer1 = http.createServer((req, res) => {
    res.setHeader("X-Backend-Peer", "vertx-peer-1");
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      ok: true,
      forwardedProto: req.headers["x-forwarded-proto"] || null,
      authorization: req.headers.authorization || null
    }));
  });
  const renderer = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<h1>NaruProf Kong</h1>");
  });

  await new Promise((r) => peer1.listen(0, "127.0.0.1", r));
  await new Promise((r) => renderer.listen(0, "127.0.0.1", r));

  process.env.NODE_ENV = "test";
  process.env.VERTX_URL = `http://127.0.0.1:${peer1.address().port}`;
  process.env.VERTX_PEER_1_URL = process.env.VERTX_URL;
  process.env.VERTX_PEER_2_URL = "";
  process.env.RENDERER_URL = `http://127.0.0.1:${renderer.address().port}`;
  process.env.GATEWAY_TO_VERTX_TOKEN = "https-cluster-token";

  const mod1 = await import(`../../mocks/gateway/kong-gateway-mock.mjs?node1=${Date.now()}`);
  const mod2 = await import(`../../mocks/gateway/kong-gateway-mock.mjs?node2=${Date.now() + 1}`);

  const httpsNode1 = mod1.createHttpsServer(certPath, keyPath);
  assert.ok(httpsNode1, "Expected TLS server to initialize from OpenSSL-generated certs");

  await new Promise((r) => mod1.server.listen(0, "127.0.0.1", r));
  await new Promise((r) => mod2.server.listen(0, "127.0.0.1", r));
  await new Promise((r) => httpsNode1.listen(0, "127.0.0.1", r));

  const n1Port = mod1.server.address().port;
  const n2Port = mod2.server.address().port;
  const tlsPort = httpsNode1.address().port;

  t.after(async () => {
    if (mod1.server.listening) { mod1.server.closeAllConnections?.(); await new Promise((r) => mod1.server.close(r)); }
    if (mod2.server.listening) { mod2.server.closeAllConnections?.(); await new Promise((r) => mod2.server.close(r)); }
    if (httpsNode1.listening) { httpsNode1.closeAllConnections?.(); await new Promise((r) => httpsNode1.close(r)); }
    peer1.closeAllConnections?.();
    await new Promise((r) => peer1.close(r));
    renderer.closeAllConnections?.();
    await new Promise((r) => renderer.close(r));
  });

  await t.test("Test D: HTTPS succeeds with trusted cert, fails with untrusted verification, and sets X-Forwarded-Proto: https", async () => {
    const ca = fs.readFileSync(certPath);
    const okRes = await new Promise((resolve, reject) => {
      const req = https.get(`https://127.0.0.1:${tlsPort}/api/echo`, { ca }, (res) => {
        let data = "";
        res.on("data", (c) => { data += c; });
        res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
      });
      req.on("error", reject);
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.forwardedProto, "https");
    assert.equal(okRes.body.authorization, "Bearer https-cluster-token");

    // Untrusted verification (default CA store rejects self-signed cert)
    await assert.rejects(() => new Promise((resolve, reject) => {
      const req = https.get(`https://127.0.0.1:${tlsPort}/api/echo`, { rejectUnauthorized: true }, resolve);
      req.on("error", reject);
    }));

    // Reserved path still blocked over HTTPS
    const blockedRes = await new Promise((resolve, reject) => {
      const req = https.get(`https://127.0.0.1:${tlsPort}/api/2`, { ca }, (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      });
      req.on("error", reject);
    });
    assert.equal(blockedRes, 404);
  });

  await t.test("Test E: both Kong nodes process requests independently and Node 2 survives Node 1 shutdown", async () => {
    const r1 = await fetch(`http://127.0.0.1:${n1Port}/api/echo`);
    const r2 = await fetch(`http://127.0.0.1:${n2Port}/api/echo`);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.deepEqual(await r1.json(), await r2.json());

    // Stop Node 1
    mod1.server.closeAllConnections?.();
    await new Promise((r) => mod1.server.close(r));
    const r2After = await fetch(`http://127.0.0.1:${n2Port}/api/echo`);
    assert.equal(r2After.status, 200);

    // Recover Node 1
    await new Promise((r) => mod1.server.listen(n1Port, "127.0.0.1", r));
    const r1Recovered = await fetch(`http://127.0.0.1:${n1Port}/api/echo`);
    assert.equal(r1Recovered.status, 200);
  });

  await t.test("Test F: config/generate-config.mjs produces drift-free two-peer and cluster configs", () => {
    const check = spawnSync(process.execPath, [path.join(gatewayDir, "config", "generate-config.mjs"), "--check"], {
      cwd: gatewayDir,
      encoding: "utf8"
    });
    assert.equal(check.status, 0, check.stderr);

    const kong1 = fs.readFileSync(path.join(gatewayDir, "config", "kong-1.0.yml"), "utf8");
    assert.match(kong1, /algorithm: round-robin/);
    assert.match(kong1, /api-stub:8081/);
    assert.match(kong1, /api-stub-2:8081/);
    assert.match(kong1, /url: http:\/\/api-stub\r?\n/);
  });
});
