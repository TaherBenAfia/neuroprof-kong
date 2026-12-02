import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const vertxScript = path.resolve(testDir, "../../mocks/vertx/vertx-mock.mjs");
const naruScript = path.resolve(testDir, "../../mocks/naru/naru-mock.mjs");
const dittoScript = path.resolve(testDir, "../../mocks/ditto/ditto-mock.mjs");

const VERTX_PORT = 28081;
const NARU_PORT = 29091;
const DITTO_PORT = 28084;

const GATEWAY_TOKEN = "test-gateway-token";
const VERTX_NARU_TOKEN = "test-vertx-naru-token";
const VERTX_TWIN_TOKEN = "test-vertx-twin-token";
const DESKTOP_SECRET = "b".repeat(64);

test("Unit: Vert.x Mock Service Contract & Edge Facade", async (t) => {
  // Spawn NARU and Ditto downstreams
  const naruProc = spawn(process.execPath, [naruScript], {
    env: { ...process.env, NARU_PORT: String(NARU_PORT), VERTX_TO_NARU_TOKEN: VERTX_NARU_TOKEN }
  });
  const dittoProc = spawn(process.execPath, [dittoScript], {
    env: { ...process.env, DITTO_PORT: String(DITTO_PORT), VERTX_TO_TWIN_TOKEN: VERTX_TWIN_TOKEN }
  });

  // Spawn Vert.x upstream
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

  // Await readiness of all three services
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

  const baseUrl = `http://127.0.0.1:${VERTX_PORT}`;

  await t.test("Readiness probe returns 200 UP", async () => {
    const res = await fetch(`${baseUrl}/internal/health/ready`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "UP");
    assert.equal(body.service, "vertx-mock");
  });

  await t.test("Rejects request without gateway token with 403", async () => {
    const res = await fetch(`${baseUrl}/api/chats`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Test" })
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.code, "gateway_auth_required");
  });

  await t.test("Rejects request with invalid desktop capability with 403", async () => {
    const res = await fetch(`${baseUrl}/api/chats`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": "invalid-short-token"
      },
      body: JSON.stringify({ title: "Test" })
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.code, "desktop_access_required");
  });

  await t.test("Blocks reserved /api/2 path with 404", async () => {
    const res = await fetch(`${baseUrl}/api/2/things/1`, {
      headers: {
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET
      }
    });
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.code, "native_path_blocked");
  });

  await t.test("Proxies /api/naruprof/twin/summary to Ditto and returns twin state", async () => {
    const res = await fetch(`${baseUrl}/api/naruprof/twin/summary`, {
      headers: {
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET
      }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.sequence, "3");
    assert.equal(body.teachingSessions, "1");
    assert.equal(res.headers.get("x-upstream-backend"), "ditto-mock");
  });

  await t.test("Proxies learning requests to NARU and returns session", async () => {
    const res = await fetch(`${baseUrl}/api/chats`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${GATEWAY_TOKEN}`,
        "X-LearnHarness-Desktop": DESKTOP_SECRET
      },
      body: JSON.stringify({ title: "Pyramid", kind: "teaching" })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.match(body.id, /^chat-/);
    assert.equal(body.title, "Pyramid");
    assert.equal(res.headers.get("x-upstream-backend"), "naru-mock");
  });
});
