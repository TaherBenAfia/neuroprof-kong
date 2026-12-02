import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const gatewayDir = path.resolve(testDir, "..");

const TEST_API_PORT = 18081;
const TEST_RENDERER_PORT = 13000;
const TEST_TOKEN = "test-gateway-to-vertx-token-secret";
const TEST_DESKTOP_SECRET = "a".repeat(64); // 64-char valid desktop secret

async function waitForServer(port) {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/internal/health/live`);
      if (res.ok) return;
    } catch {}
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) return;
    } catch {}
    await delay(100);
  }
  throw new Error(`Server on port ${port} did not start`);
}

test("Stub behavioral suite", async (t) => {
  // Start API stub in desktop-server mode
  const apiProcess = spawn(process.execPath, [path.join(gatewayDir, "stubs", "api-server.mjs")], {
    env: {
      ...process.env,
      API_PORT: String(TEST_API_PORT),
      GATEWAY_TO_VERTX_TOKEN: TEST_TOKEN,
      LH_DESKTOP_API_SECRET: TEST_DESKTOP_SECRET,
      LH_DESKTOP_SERVER: "1",
      PUBLIC_ORIGIN: `http://127.0.0.1:${TEST_API_PORT}`
    }
  });

  // Start Renderer stub
  const rendererProcess = spawn(process.execPath, [path.join(gatewayDir, "stubs", "renderer-server.mjs")], {
    env: {
      ...process.env,
      RENDERER_PORT: String(TEST_RENDERER_PORT)
    }
  });

  t.after(() => {
    apiProcess.kill("SIGTERM");
    rendererProcess.kill("SIGTERM");
  });

  await waitForServer(TEST_API_PORT);
  await waitForServer(TEST_RENDERER_PORT);

  const apiBase = `http://127.0.0.1:${TEST_API_PORT}`;
  const rendererBase = `http://127.0.0.1:${TEST_RENDERER_PORT}`;

  await t.test("API stub rejects requests without gateway token", async () => {
    const res = await fetch(`${apiBase}/api/chats`, {
      headers: { "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET }
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.code, "gateway_auth_required");
  });

  await t.test("API stub accepts requests with correct gateway token and desktop capability", async () => {
    const res = await fetch(`${apiBase}/api/echo?q=test`, {
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET
      }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.query.q, "test");
  });

  await t.test("Desktop capability check accepts 64-char valid secret", async () => {
    const res = await fetch(`${apiBase}/api/chat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        "Content-Type": "application/json",
        "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET
      },
      body: JSON.stringify({ chatId: "c1", input: { type: "text", text: "hello" } })
    });
    assert.equal(res.status, 200);
  });

  await t.test("Desktop capability check rejects invalid or truncated secret", async () => {
    const res = await fetch(`${apiBase}/api/chat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        "Content-Type": "application/json",
        "X-LearnHarness-Desktop": "short-secret"
      },
      body: JSON.stringify({ chatId: "c1", input: { type: "text", text: "hello" } })
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.code, "desktop_access_required");
  });

  await t.test("Renderer stub serves app with NaruProf Kong title on / and /apiary", async () => {
    const rootRes = await fetch(`${rendererBase}/`);
    assert.equal(rootRes.status, 200);
    const rootText = await rootRes.text();
    assert.match(rootText, /NaruProf Kong/);

    const apiaryRes = await fetch(`${rendererBase}/apiary`);
    assert.equal(apiaryRes.status, 200);
    const apiaryText = await apiaryRes.text();
    assert.match(apiaryText, /NaruProf Kong/);
  });

  await t.test("Events SSE stream emits initial activity frame", async () => {
    const res = await fetch(`${apiBase}/api/events`, {
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET,
        Accept: "text/event-stream"
      }
    });
    assert.equal(res.status, 200);
    const reader = res.body.getReader();
    const { value } = await reader.read();
    const text = new TextDecoder().decode(value);
    assert.match(text, /event: activity/);
    await reader.cancel();
  });

  await t.test("Mutation counter increments on accepted post", async () => {
    const beforeRes = await fetch(`${apiBase}/api/test/accepted-posts`, {
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET
      }
    });
    assert.equal(beforeRes.status, 200);
    const before = (await beforeRes.json()).acceptedPosts;

    await fetch(`${apiBase}/api/chat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        "Content-Type": "application/json",
        "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET
      },
      body: JSON.stringify({ chatId: "c1", input: { type: "text", text: "hello" } })
    });

    const afterRes = await fetch(`${apiBase}/api/test/accepted-posts`, {
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET
      }
    });
    assert.equal(afterRes.status, 200);
    const after = (await afterRes.json()).acceptedPosts;
    assert.equal(after, before + 1);
  });

  await t.test("Integrated launcher refuses unconfirmed reset and warns of volume destruction", async () => {
    const launchScript = path.join(gatewayDir, "scripts", "launch-integrated.mjs");
    const result = await new Promise((resolve) => {
      const child = spawn(process.execPath, [launchScript, "--reset"], {
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"]
      });
      let stderr = "";
      child.stderr.on("data", (chunk) => { stderr += chunk; });
      child.on("exit", (code) => { resolve({ code, stderr }); });
    });

    assert.equal(result.code, 1, "Should exit with non-zero exit code");
    assert.match(result.stderr, /DESTRUCTIVE RESET OPERATION DETECTED/, "Must display destructive reset warning");
    assert.match(result.stderr, /naruprof_vertx_data/, "Must specifically warn about vertx data volume");
    assert.match(result.stderr, /naruprof_naru_data/, "Must specifically warn about naru data volume");
    assert.match(result.stderr, /naruprof_ditto_data/, "Must specifically warn about ditto data volume");
  });

  await t.test("SSE streaming delivers frames incrementally with recorded latency", async () => {
    const startMs = Date.now();
    const res = await fetch(`${apiBase}/api/chats/chat-incremental/stream`, {
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET,
        Accept: "text/event-stream"
      }
    });
    assert.equal(res.status, 200);

    const reader = res.body.getReader();
    const frames = [];

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const text = new TextDecoder().decode(value);
      frames.push({ text, timestampMs: Date.now() - startMs });
    }

    assert(frames.length >= 2, `Expected at least 2 incremental frames, got ${frames.length}`);
    const firstFrameLatency = frames[0].timestampMs;
    assert(firstFrameLatency < 50, `First frame must arrive quickly (<50ms), got ${firstFrameLatency}ms`);
    assert(frames[1].timestampMs >= 40, `Second frame must be delivered incrementally, got ${frames[1].timestampMs}ms`);
    assert.match(frames[0].text, /slot":0,"text":"Why"/);
    assert.match(frames[frames.length - 1].text, /\[DONE\]/);
  });

  await t.test("SSE stream preserves heartbeats and quiet stream stays open", async () => {
    // Request with 50ms heartbeat interval to verify comment heartbeats
    const res = await fetch(`${apiBase}/api/events?heartbeat_ms=50`, {
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET,
        Accept: "text/event-stream"
      }
    });
    assert.equal(res.status, 200);

    const reader = res.body.getReader();
    const chunks = [];
    // Read initial frame and at least one heartbeat ping
    for (let i = 0; i < 2; i++) {
      const { value } = await reader.read();
      chunks.push(new TextDecoder().decode(value));
    }
    await reader.cancel(); // Disconnect client cleanly

    assert.match(chunks[0], /event: activity/);
    assert.match(chunks[1], /: ping/);
  });

  await t.test("SSE reattachment to settled chat emits turn-settled and sentinel", async () => {
    // Ensure chat-incremental was settled in earlier test
    const res = await fetch(`${apiBase}/api/chats/chat-incremental/stream?reattach=true`, {
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET,
        Accept: "text/event-stream"
      }
    });
    assert.equal(res.status, 200);
    const body = await res.text();
    assert.match(body, /event: turn-settled/);
    assert.match(body, /"status":"settled"/);
    assert.match(body, /data: \[DONE\]/);
  });

  await t.test("Abrupt socket drop on /api/mock/close does not duplicate accepted mutations", async () => {
    const beforeRes = await fetch(`${apiBase}/api/test/accepted-posts`, {
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET
      }
    });
    const before = (await beforeRes.json()).acceptedPosts;

    try {
      await fetch(`${apiBase}/api/mock/close`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${TEST_TOKEN}`,
          "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET
        }
      });
    } catch {}

    const afterRes = await fetch(`${apiBase}/api/test/accepted-posts`, {
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        "X-LearnHarness-Desktop": TEST_DESKTOP_SECRET
      }
    });
    const after = (await afterRes.json()).acceptedPosts;
    assert.equal(after, before + 1, "Counter must increment exactly once without retry multiplication");
  });
});
