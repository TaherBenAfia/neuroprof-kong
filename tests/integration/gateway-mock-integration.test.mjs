import test from "node:test";
import assert from "node:assert/strict";

const DEFAULT_DESKTOP_SECRET = "naruprof-local-stub-secret-desktop-token-at-least-64-characters-long-for-valid-verification";
const publicOrigin = process.env.NARUPROF_PUBLIC_ORIGIN || "http://127.0.0.1:8080";
const gatewayToken = process.env.GATEWAY_TO_VERTX_TOKEN || "mock-gateway-to-vertx-token";
const desktopCapability = process.env.LH_DESKTOP_API_SECRET || DEFAULT_DESKTOP_SECRET;

test("Integration: Real Kong Gateway Route & Plugin Execution", async (t) => {
  // Probe Kong gateway readiness on public listener
  let kongRunning = false;
  try {
    const probe = await fetch(`${publicOrigin}/health`, { signal: AbortSignal.timeout(1000) });
    // If Kong is running, /health reaches renderer or responds
    kongRunning = true;
  } catch {
    kongRunning = false;
  }

  if (!kongRunning) {
    console.log(`[STATUS: BLOCKED] Real Kong 3.9.1 gateway is not reachable at ${publicOrigin}.`);
    console.log("[EVIDENCE] Cannot connect to port 8080. Start real Kong via Docker or native binary to execute.");
    t.skip("Real Kong Gateway integration tests are BLOCKED: gateway not listening at " + publicOrigin);
    return;
  }

  await t.test("Kong executes naruprof-trust plugin and routes to Vert.x", async () => {
    const res = await fetch(`${publicOrigin}/api/echo?queryParam=testValue`, {
      headers: {
        "X-LearnHarness-Desktop": desktopCapability,
        "Authorization": "Bearer caller-forged-token",
        "X-Forwarded-For": "10.0.0.99",
        "X-Request-ID": "valid_client_req_id_123"
      }
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.path, "/api/echo");
    assert.equal(body.query.queryParam, "testValue");

    // Verify caller-forged token was stripped and replaced by gateway token
    assert.notEqual(body.headers.authorization, "Bearer caller-forged-token");
  });

  await t.test("Kong blocks native and management prefixes at edge (404)", async () => {
    for (const p of ["/api/2", "/api/2/things", "/admin", "/metrics", "/internal"]) {
      const res = await fetch(`${publicOrigin}${p}`);
      assert.equal(res.status, 404, `Path ${p} must be blocked at Kong edge`);
    }
  });

  await t.test("Kong routes / and /apiary to renderer with catch-all", async () => {
    const rootRes = await fetch(`${publicOrigin}/`);
    assert.equal(rootRes.status, 200);
    const text = await rootRes.text();
    assert.match(text, /NaruProf Kong/);

    const apiaryRes = await fetch(`${publicOrigin}/apiary`);
    assert.equal(apiaryRes.status, 200);
  });
});
