import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const dittoScript = path.resolve(testDir, "../../mocks/ditto/ditto-mock.mjs");
const TEST_PORT = 28083;
const TEST_TOKEN = "test-twin-secret-token";

test("Unit: Eclipse Ditto Mock Service Contract", async (t) => {
  const dittoProc = spawn(process.execPath, [dittoScript], {
    env: {
      ...process.env,
      DITTO_PORT: String(TEST_PORT),
      VERTX_TO_TWIN_TOKEN: TEST_TOKEN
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
    try { dittoProc.kill("SIGTERM"); } catch {}
  });

  const baseUrl = `http://127.0.0.1:${TEST_PORT}`;

  await t.test("Health endpoint returns 200 UP", async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "UP");
    assert.equal(body.service, "ditto-mock");
  });

  await t.test("Rejects unauthenticated requests with 401", async () => {
    const res = await fetch(`${baseUrl}/internal/v1/profiles/f7933216-20db-49cb-90e0-3a9d5396966d/summary`);
    assert.equal(res.status, 401);
    const body = await res.json();
    assert.equal(body.code, "twin_unauthorized");
  });

  await t.test("Returns exact contract schema for valid twin profile summary", async () => {
    const res = await fetch(`${baseUrl}/internal/v1/profiles/f7933216-20db-49cb-90e0-3a9d5396966d/summary`, {
      headers: { "Authorization": `Bearer ${TEST_TOKEN}` }
    });
    assert.equal(res.status, 200);
    const body = await res.json();

    // Verify exact contract structure (§5.2 in integration-v1.md)
    assert.equal(body.profileId, "f7933216-20db-49cb-90e0-3a9d5396966d");
    assert.equal(typeof body.sequence, "string");
    assert.equal(typeof body.teachingSessions, "string");
    assert.equal(typeof body.practiceSessions, "string");
    assert.equal(typeof body.propositions, "string");
    assert.equal(typeof body.reasoningChains, "string");
    assert.equal(body.sequence, "3");
    assert.equal(body.teachingSessions, "1");
    assert.equal(body.practiceSessions, "1");
    assert.equal(body.propositions, "2");
    assert.equal(body.reasoningChains, "1");
  });

  await t.test("Returns 404 twin_missing for deleted or missing profile", async () => {
    const res = await fetch(`${baseUrl}/internal/v1/profiles/missing/summary`, {
      headers: { "Authorization": `Bearer ${TEST_TOKEN}` }
    });
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.code, "twin_missing");
  });

  await t.test("Returns 503 twin_unavailable when backend is bootstrapping", async () => {
    const res = await fetch(`${baseUrl}/internal/v1/profiles/unavailable/summary`, {
      headers: { "Authorization": `Bearer ${TEST_TOKEN}` }
    });
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.code, "twin_unavailable");
  });

  await t.test("Simulates competing twin conflict (409) on outdated revision", async () => {
    const res = await fetch(`${baseUrl}/api/2/things/naruprof.default:thing-1`, {
      method: "PUT",
      headers: {
        "Authorization": `Bearer ${TEST_TOKEN}`,
        "If-Match": '"0"',
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ attributes: { state: "updated" } })
    });
    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.code, "ditto_conflict");
  });
});
