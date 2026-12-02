import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

test("Unit: Gateway edge normalization, X-Forwarded-Proto trust, and SSE/NDJSON passthrough", async (t) => {
  const seenVertxRequests = [];
  const vertxStub = http.createServer((req, res) => {
    seenVertxRequests.push({ url: req.url, method: req.method, headers: req.headers });
    if (req.url === "/api/chat" && req.method === "POST") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write("data: {\"type\":\"settled\"}\n\n");
      res.end("data: [DONE]\n\n");
      return;
    }
    if (req.url === "/api/chats/c1/side-chats" && req.method === "POST") {
      res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      res.end("{\"chunk\":\"hi\"}\n");
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
  });

  const rendererStub = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("renderer:" + req.url);
  });

  await new Promise((r) => vertxStub.listen(0, "127.0.0.1", r));
  await new Promise((r) => rendererStub.listen(0, "127.0.0.1", r));
  const vPort = vertxStub.address().port;
  const rPort = rendererStub.address().port;

  process.env.NODE_ENV = "test";
  process.env.VERTX_URL = `http://127.0.0.1:${vPort}`;
  process.env.RENDERER_URL = `http://127.0.0.1:${rPort}`;
  process.env.GATEWAY_TO_VERTX_TOKEN = "test-gw-token";

  const { server: gateway } = await import(`../../mocks/gateway/kong-gateway-mock.mjs?t=${Date.now()}`);
  await new Promise((r) => gateway.listen(0, "127.0.0.1", r));
  const gPort = gateway.address().port;

  t.after(async () => {
    await new Promise((r) => gateway.close(r));
    await new Promise((r) => vertxStub.close(r));
    await new Promise((r) => rendererStub.close(r));
  });

  await t.test("blocks encoded and dot-normalized reserved paths with 404 native_path_blocked", async () => {
    for (const p of ["/api/2", "/api/2/things", "/api/%32", "/%61dmin", "/internal/../internal", "/metrics/jvm", "/apiary-native/v1"]) {
      const res = await fetch(`http://127.0.0.1:${gPort}${p}`);
      assert.equal(res.status, 404, `Expected 404 for ${p}`);
      const body = await res.json();
      assert.equal(body.code, "native_path_blocked", `Expected native_path_blocked for ${p}`);
    }
  });

  await t.test("overwrites spoofed X-Forwarded-Proto and injects single gateway bearer", async () => {
    seenVertxRequests.length = 0;
    const res = await fetch(`http://127.0.0.1:${gPort}/api/settings`, {
      headers: {
        "Authorization": "Bearer caller-spoof",
        "X-Forwarded-Proto": "https",
        "X-NaruProf-Internal": "evil"
      }
    });
    assert.equal(res.status, 200);
    assert.equal(seenVertxRequests.length, 1);
    const h = seenVertxRequests[0].headers;
    assert.equal(h["authorization"], "Bearer test-gw-token");
    assert.equal(h["x-forwarded-proto"], "http");
    assert.equal(h["x-naruprof-internal"], undefined);
  });

  await t.test("preserves no-cache, no-transform on POST /api/chat SSE and POST side-chat NDJSON", async () => {
    const sseRes = await fetch(`http://127.0.0.1:${gPort}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chatId: "c1", input: { type: "text", text: "hi" } })
    });
    assert.equal(sseRes.status, 200);
    assert.equal(sseRes.headers.get("cache-control"), "no-cache, no-transform");
    const sseText = await sseRes.text();
    assert.match(sseText, /data: \[DONE\]/);

    const ndjsonRes = await fetch(`http://127.0.0.1:${gPort}/api/chats/c1/side-chats`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "side" })
    });
    assert.equal(ndjsonRes.status, 200);
    assert.equal(ndjsonRes.headers.get("cache-control"), "no-cache, no-transform");
    const ndjsonText = await ndjsonRes.text();
    assert.match(ndjsonText, /"chunk":"hi"/);
  });
});
