import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const vertxScript = path.resolve(testDir, "../../mocks/vertx/vertx-mock.mjs");
const TEST_PORT = 28090;
const GATEWAY_TOKEN = "streaming-test-token";
const DESKTOP_SECRET = "c".repeat(64);

test("Behavioral: Mock Streaming, Incrementality & Reattachment", async (t) => {
  const vertxProc = spawn(process.execPath, [vertxScript], {
    env: {
      ...process.env,
      VERTX_PORT: String(TEST_PORT),
      GATEWAY_TO_VERTX_TOKEN: GATEWAY_TOKEN,
      LH_DESKTOP_API_SECRET: DESKTOP_SECRET,
      LH_DESKTOP_SERVER: "1"
    }
  });

  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${TEST_PORT}/internal/health/ready`);
      if (res.ok) break;
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }

  t.after(() => {
    try { vertxProc.kill("SIGTERM"); } catch {}
  });

  const baseUrl = `http://127.0.0.1:${TEST_PORT}`;

  await t.test("SSE chat stream delivers incremental frames with precise timing", async () => {
    const startMs = Date.now();
    const res = await fetch(`${baseUrl}/api/chats/chat-stream-1/stream`, {
      headers: {
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET,
        "Accept": "text/event-stream"
      }
    });

    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type")?.startsWith("text/event-stream"), true);
    assert.equal(res.headers.get("x-accel-buffering"), "no");

    const reader = res.body.getReader();
    const chunks = [];

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const text = new TextDecoder().decode(value);
      chunks.push({ text, offsetMs: Date.now() - startMs });
    }

    assert(chunks.length >= 2, `Expected multiple incremental chunks, got ${chunks.length}`);
    const firstFrameLatency = chunks[0].offsetMs;
    assert(firstFrameLatency < 100, `First frame must arrive under 100ms, took ${firstFrameLatency}ms`);
    assert(chunks[1].offsetMs >= 40, `Second frame must be delivered incrementally, took ${chunks[1].offsetMs}ms`);
    assert.match(chunks[0].text, /slot":0,"text":"Why"/);
    assert.match(chunks[chunks.length - 1].text, /\[DONE\]/);
  });

  await t.test("SSE global activity stream preserves heartbeats and handles disconnect", async () => {
    const res = await fetch(`${baseUrl}/api/events?heartbeat_ms=60`, {
      headers: {
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET,
        "Accept": "text/event-stream"
      }
    });

    assert.equal(res.status, 200);
    const reader = res.body.getReader();

    // Read initial event: activity frame
    const frame1 = await reader.read();
    const text1 = new TextDecoder().decode(frame1.value);
    assert.match(text1, /event: activity/);

    // Read second frame (the comment heartbeat ping)
    const frame2 = await reader.read();
    const text2 = new TextDecoder().decode(frame2.value);
    assert.match(text2, /: ping/);

    // Clean client disconnect
    await reader.cancel();
  });

  await t.test("SSE reattachment to settled chat emits turn-settled and sentinel", async () => {
    // chat-stream-1 was settled in earlier test
    const res = await fetch(`${baseUrl}/api/chats/chat-stream-1/stream?reattach=true`, {
      headers: {
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET,
        "Accept": "text/event-stream"
      }
    });

    assert.equal(res.status, 200);
    const body = await res.text();
    assert.match(body, /event: turn-settled/);
    assert.match(body, /"status":"settled"/);
    assert.match(body, /data: \[DONE\]/);
  });
});
