import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const vertxScript = path.resolve(testDir, "../../mocks/vertx/vertx-mock.mjs");
const naruScript = path.resolve(testDir, "../../mocks/naru/naru-mock.mjs");
const dittoScript = path.resolve(testDir, "../../mocks/ditto/ditto-mock.mjs");

const VERTX_PORT = 28092;
const NARU_PORT = 29092;
const DITTO_PORT = 28086;

const GATEWAY_TOKEN = "gw-multi-token";
const VERTX_NARU_TOKEN = "vn-multi-token";
const VERTX_TWIN_TOKEN = "vt-multi-token";
const DESKTOP_SECRET = "d".repeat(64);

test("Behavioral: Multi-Module Cross-Service Interaction & Failure Isolation", async (t) => {
  let naruProc = spawn(process.execPath, [naruScript], {
    env: { ...process.env, NARU_PORT: String(NARU_PORT), VERTX_TO_NARU_TOKEN: VERTX_NARU_TOKEN }
  });

  let dittoProc = spawn(process.execPath, [dittoScript], {
    env: { ...process.env, DITTO_PORT: String(DITTO_PORT), VERTX_TO_TWIN_TOKEN: VERTX_TWIN_TOKEN }
  });

  const vertxProc = spawn(process.execPath, [vertxScript], {
    env: {
      ...process.env,
      VERTX_PORT: String(VERTX_PORT),
      NARU_HTTP_URL: `http://127.0.0.1:${NARU_PORT}`,
      TWIN_URL: `http://127.0.0.1:${DITTO_PORT}`,
      GATEWAY_TO_VERTX_TOKEN: GATEWAY_TOKEN,
      VERTX_TO_NARU_TOKEN: VERTX_NARU_TOKEN,
      VERTX_TO_TWIN_TOKEN: VERTX_TWIN_TOKEN,
      LH_DESKTOP_API_SECRET: DESKTOP_SECRET,
      LH_DESKTOP_SERVER: "1"
    }
  });

  // Await readiness of all three services before tests
  for (const { port: p, path: ep } of [
    { port: NARU_PORT, path: "/health" },
    { port: DITTO_PORT, path: "/health" },
    { port: VERTX_PORT, path: "/internal/health/ready" }
  ]) {
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${p}${ep}`);
        if (res.ok) break;
      } catch {}
      await new Promise(r => setTimeout(r, 150));
    }
  }

  t.after(() => {
    try { vertxProc.kill("SIGTERM"); } catch {}
    try { naruProc.kill("SIGTERM"); } catch {}
    try { dittoProc.kill("SIGTERM"); } catch {}
  });

  const vertxBase = `http://127.0.0.1:${VERTX_PORT}`;
  const dittoBase = `http://127.0.0.1:${DITTO_PORT}`;
  const naruBase = `http://127.0.0.1:${NARU_PORT}`;

  await t.test("Multi-module scenario: Teaching creation, turn admission, and twin state read", async () => {
    // 1. Create chat via Vert.x -> NARU
    const chatRes = await fetch(`${vertxBase}/api/chats`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET
      },
      body: JSON.stringify({ title: "Pyramid Geometry", kind: "teaching" })
    });
    assert.equal(chatRes.status, 200);
    const chat = await chatRes.json();
    assert.equal(chat.title, "Pyramid Geometry");

    // 2. Submit chat turn via Vert.x -> NARU
    const turnRes = await fetch(`${vertxBase}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET
      },
      body: JSON.stringify({ chatId: chat.id, input: { type: "text", text: "What is the volume?" } })
    });
    assert.equal(turnRes.status, 200);
    const turn = await turnRes.json();
    assert.equal(turn.ok, true);

    // 3. Read digital twin via Vert.x -> Ditto
    const twinRes = await fetch(`${vertxBase}/api/naruprof/twin/summary`, {
      headers: {
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET
      }
    });
    assert.equal(twinRes.status, 200);
    const twin = await twinRes.json();
    assert.equal(twin.sequence, "3");
    assert.equal(twin.teachingSessions, "1");
  });

  await t.test("Failure isolation: Ditto outage (503) does not impact NARU learning operations", async () => {
    // Inject 503 outage on Ditto
    await fetch(`${dittoBase}/_mock/fault`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: 503 })
    });

    // Twin read reflects outage (503)
    const twinRes = await fetch(`${vertxBase}/api/naruprof/twin/summary`, {
      headers: {
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET
      }
    });
    assert.equal(twinRes.status, 503);

    // BUT NARU learning chat MUST continue working normally
    const chatRes = await fetch(`${vertxBase}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET
      },
      body: JSON.stringify({ chatId: "c1", input: { type: "text", text: "Continue learning uninterrupted" } })
    });
    assert.equal(chatRes.status, 200);
    const chat = await chatRes.json();
    assert.equal(chat.ok, true);

    // Clear fault
    await fetch(`${dittoBase}/_mock/reset`, { method: "POST" });
  });

  await t.test("Upstream recovery: Restoring a failed service restores functionality", async () => {
    // Inject failure on NARU
    await fetch(`${naruBase}/_mock/fault`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: 503 })
    });

    // Chat fails with 503
    const failRes = await fetch(`${vertxBase}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET
      },
      body: JSON.stringify({ chatId: "c1", input: { type: "text", text: "Test" } })
    });
    assert.equal(failRes.status, 503);

    // Reset NARU
    await fetch(`${naruBase}/_mock/reset`, { method: "POST" });

    // Chat recovers immediately to 200
    const okRes = await fetch(`${vertxBase}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET
      },
      body: JSON.stringify({ chatId: "c1", input: { type: "text", text: "Test Recovered" } })
    });
    assert.equal(okRes.status, 200);
    assert.equal((await okRes.json()).ok, true);
  });
});
