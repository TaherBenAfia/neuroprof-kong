import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { setTimeout as delay } from "node:timers/promises";

function createPeerServer(peerId) {
  let healthy = true;
  const server = http.createServer((req, res) => {
    res.setHeader("X-Backend-Peer", peerId);
    if (req.url === "/internal/health/ready") {
      res.writeHead(healthy ? 200 : 503, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ status: healthy ? "ready" : "down", peerId }));
    }
    if (req.url?.startsWith("/api/echo")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({
        peerId,
        authorization: req.headers.authorization || null,
        forwardedProto: req.headers["x-forwarded-proto"] || null
      }));
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, peerId }));
  });
  return {
    server,
    setHealthy: (v) => { healthy = v; }
  };
}

test("Behavioral: Two-peer load balancing, failover, and recovery (Tests B & C)", async (t) => {
  const peer1 = createPeerServer("vertx-peer-1");
  const peer2 = createPeerServer("vertx-peer-2");
  const renderer = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("renderer-ok");
  });

  await new Promise((r) => peer1.server.listen(0, "127.0.0.1", r));
  await new Promise((r) => peer2.server.listen(0, "127.0.0.1", r));
  await new Promise((r) => renderer.listen(0, "127.0.0.1", r));

  const p1Port = peer1.server.address().port;
  const p2Port = peer2.server.address().port;
  const rPort = renderer.address().port;

  process.env.NODE_ENV = "test";
  process.env.VERTX_PEER_1_URL = `http://127.0.0.1:${p1Port}`;
  process.env.VERTX_PEER_2_URL = `http://127.0.0.1:${p2Port}`;
  process.env.VERTX_PEER_1_WEIGHT = "100";
  process.env.VERTX_PEER_2_WEIGHT = "100";
  process.env.RENDERER_URL = `http://127.0.0.1:${rPort}`;
  process.env.GATEWAY_TO_VERTX_TOKEN = "lb-test-token";

  const { server: gateway } = await import(`../../mocks/gateway/kong-gateway-mock.mjs?lb=${Date.now()}`);
  await new Promise((r) => gateway.listen(0, "127.0.0.1", r));
  const gPort = gateway.address().port;

  t.after(async () => {
    gateway.closeAllConnections?.();
    await new Promise((r) => gateway.close(r));
    if (peer1.server.listening) { peer1.server.closeAllConnections?.(); await new Promise((r) => peer1.server.close(r)); }
    if (peer2.server.listening) { peer2.server.closeAllConnections?.(); await new Promise((r) => peer2.server.close(r)); }
    renderer.closeAllConnections?.();
    await new Promise((r) => renderer.close(r));
  });

  await t.test("Test B: distributes 100 requests across both peers with naruprof-trust intact", async () => {
    const counts = { "vertx-peer-1": 0, "vertx-peer-2": 0 };
    for (let i = 0; i < 100; i++) {
      const res = await fetch(`http://127.0.0.1:${gPort}/api/echo`, {
        headers: { Authorization: "Bearer spoofed" }
      });
      assert.equal(res.status, 200);
      const peerHeader = res.headers.get("x-backend-peer");
      assert.ok(peerHeader === "vertx-peer-1" || peerHeader === "vertx-peer-2");
      counts[peerHeader] += 1;
      const body = await res.json();
      assert.equal(body.authorization, "Bearer lb-test-token");
    }
    assert.equal(counts["vertx-peer-1"], 50);
    assert.equal(counts["vertx-peer-2"], 50);
  });

  await t.test("Test C: excludes stopped Peer 1, routes to Peer 2, and recovers when Peer 1 restarts", async () => {
    peer1.server.closeAllConnections?.();
    await new Promise((r) => peer1.server.close(r));

    // Trigger passive detection if first request hits closed peer1
    for (let i = 0; i < 2; i++) {
      await fetch(`http://127.0.0.1:${gPort}/api/echo`);
    }

    // Subsequent requests must route cleanly to vertx-peer-2
    for (let i = 0; i < 10; i++) {
      const res = await fetch(`http://127.0.0.1:${gPort}/api/echo`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-backend-peer"), "vertx-peer-2");
    }

    // Restart peer1 on the same port and wait for recovery probe
    await new Promise((r) => peer1.server.listen(p1Port, "127.0.0.1", r));
    await delay(400);

    const recoveredCounts = { "vertx-peer-1": 0, "vertx-peer-2": 0 };
    for (let i = 0; i < 10; i++) {
      const res = await fetch(`http://127.0.0.1:${gPort}/api/echo`);
      assert.equal(res.status, 200);
      recoveredCounts[res.headers.get("x-backend-peer")] += 1;
    }
    assert.ok(recoveredCounts["vertx-peer-1"] > 0, "Expected vertx-peer-1 to recover");
    assert.ok(recoveredCounts["vertx-peer-2"] > 0, "Expected vertx-peer-2 to stay active");
  });
});
