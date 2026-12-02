import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const naruScript = path.resolve(testDir, "../../mocks/naru/naru-mock.mjs");
const TEST_PORT = 19095;
const TEST_TOKEN = "fault-test-token";

test("Behavioral: Mock Failure Injection & Recovery", async (t) => {
  const naruProc = spawn(process.execPath, [naruScript], {
    env: {
      ...process.env,
      NARU_PORT: String(TEST_PORT),
      VERTX_TO_NARU_TOKEN: TEST_TOKEN
    }
  });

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

  // Reset before each sub-test
  t.beforeEach(async () => {
    await fetch(`${baseUrl}/_mock/reset`, { method: "POST" });
  });

  await t.test("Simulates HTTP 4xx and 5xx status codes deterministically", async () => {
    const errorCodes = [400, 401, 403, 404, 409, 429, 500, 502, 503, 504];

    for (const code of errorCodes) {
      await fetch(`${baseUrl}/_mock/fault`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: code })
      });

      const res = await fetch(`${baseUrl}/api/chats`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${TEST_TOKEN}`
        },
        body: JSON.stringify({ title: "Test" })
      });

      assert.equal(res.status, code, `Expected HTTP ${code}`);
      const body = await res.json();
      assert.equal(body.status, code);
      assert.equal(body.service, "naru-mock");
    }
  });

  await t.test("Simulates artificial upstream latency", async () => {
    await fetch(`${baseUrl}/_mock/fault`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ latencyMs: 150 })
    });

    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/echo`, {
      headers: { "Authorization": `Bearer ${TEST_TOKEN}` }
    });
    const elapsed = Date.now() - start;

    assert.equal(res.status, 200);
    assert(elapsed >= 140, `Request took ${elapsed}ms, expected >= 140ms`);
  });

  await t.test("Simulates upstream timeout (504)", async () => {
    await fetch(`${baseUrl}/_mock/fault`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timeoutMs: 100 })
    });

    const res = await fetch(`${baseUrl}/api/echo`, {
      headers: { "Authorization": `Bearer ${TEST_TOKEN}` }
    });
    assert.equal(res.status, 504);
    const body = await res.json();
    assert.equal(body.code, "upstream_timeout");
  });

  await t.test("Simulates connection drop / socket destruction", async () => {
    await fetch(`${baseUrl}/_mock/fault`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dropSocket: true })
    });

    let threw = false;
    try {
      await fetch(`${baseUrl}/api/echo`, {
        headers: { "Authorization": `Bearer ${TEST_TOKEN}` }
      });
    } catch (err) {
      threw = true;
    }
    assert(threw, "Socket drop should cause client fetch to throw");
  });

  await t.test("Reset endpoint clears all faults and restores healthy behavior", async () => {
    // Inject 500 error
    await fetch(`${baseUrl}/_mock/fault`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: 500 })
    });

    const failingRes = await fetch(`${baseUrl}/api/echo`, {
      headers: { "Authorization": `Bearer ${TEST_TOKEN}` }
    });
    assert.equal(failingRes.status, 500);

    // Reset faults
    const resetRes = await fetch(`${baseUrl}/_mock/reset`, { method: "POST" });
    assert.equal(resetRes.status, 200);

    // Request now succeeds with 200
    const healthyRes = await fetch(`${baseUrl}/api/echo`, {
      headers: { "Authorization": `Bearer ${TEST_TOKEN}` }
    });
    assert.equal(healthyRes.status, 200);
  });
});
