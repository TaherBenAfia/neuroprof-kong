import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const naruScript = path.resolve(testDir, "../../mocks/naru/naru-mock.mjs");
const TEST_PORT = 29090;
const TEST_TOKEN = "test-naru-secret-token";

test("Unit: NARU Mock Service Contract", async (t) => {
  const naruProc = spawn(process.execPath, [naruScript], {
    env: {
      ...process.env,
      NARU_PORT: String(TEST_PORT),
      VERTX_TO_NARU_TOKEN: TEST_TOKEN
    }
  });

  // Wait for server readiness
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${TEST_PORT}/health`);
      if (res.ok) break;
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }

  t.after(() => {
    try { naruProc.kill("SIGTERM"); } catch {}
  });

  const baseUrl = `http://127.0.0.1:${TEST_PORT}`;

  await t.test("Health endpoints return 200 UP", async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "UP");
    assert.equal(body.service, "naru-mock");
  });

  await t.test("Rejects unauthenticated requests with 401", async () => {
    const res = await fetch(`${baseUrl}/api/chats`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Test" })
    });
    assert.equal(res.status, 401);
    const body = await res.json();
    assert.equal(body.code, "naru_unauthorized");
  });

  await t.test("Creates chat session with valid authorization", async () => {
    const res = await fetch(`${baseUrl}/api/chats`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${TEST_TOKEN}`
      },
      body: JSON.stringify({ title: "Fractions", kind: "teaching" })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.match(body.id, /^chat-/);
    assert.equal(body.title, "Fractions");
    assert.equal(body.kind, "teaching");
  });

  await t.test("Submits chat turn successfully", async () => {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${TEST_TOKEN}`
      },
      body: JSON.stringify({ chatId: "c1", input: { type: "text", text: "Why?" } })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert(body.acceptedPosts >= 1);
  });

  await t.test("Returns 409 on overlapping turn", async () => {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${TEST_TOKEN}`
      },
      body: JSON.stringify({ chatId: "c1", input: { type: "text", text: "Overlap" } })
    });
    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.code, "overlapping_turn");
  });

  await t.test("Returns 412 on stale plugin submission", async () => {
    const res = await fetch(`${baseUrl}/api/chats/stale`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${TEST_TOKEN}`
      },
      body: "{}"
    });
    assert.equal(res.status, 412);
    const body = await res.json();
    assert.equal(body.code, "stale_plugin_submission");
  });

  await t.test("Serves binary asset with octet-stream Content-Type", async () => {
    const res = await fetch(`${baseUrl}/api/chats/assets/binary`, {
      headers: { "Authorization": `Bearer ${TEST_TOKEN}` }
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "application/octet-stream");
    const buf = await res.arrayBuffer();
    assert.equal(buf.byteLength, 5);
  });

  await t.test("Accepts normal graph import and rejects oversized payload (>26 MiB)", async () => {
    // Normal import
    const normalRes = await fetch(`${baseUrl}/api/graph/import`, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        "Authorization": `Bearer ${TEST_TOKEN}`
      },
      body: "sample notes content"
    });
    assert.equal(normalRes.status, 200);
    const normalBody = await normalRes.json();
    assert.equal(normalBody.results[0].ok, true);

    // Oversized import (> 26 MiB)
    const oversizedChunk = new Uint8Array(26 * 1024 * 1024 + 10);
    const overRes = await fetch(`${baseUrl}/api/graph/import`, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        "Authorization": `Bearer ${TEST_TOKEN}`
      },
      body: oversizedChunk
    });
    assert.equal(overRes.status, 413);
    const overBody = await overRes.json();
    assert.equal(overBody.error, "Import request is too large");
  });
});
