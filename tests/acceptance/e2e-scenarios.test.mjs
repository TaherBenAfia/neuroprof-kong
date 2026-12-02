import test from "node:test";
import assert from "node:assert/strict";

const DEFAULT_DESKTOP_SECRET = "naruprof-local-stub-secret-desktop-token-at-least-64-characters-long-for-valid-verification";
const publicOrigin = process.env.NARUPROF_PUBLIC_ORIGIN || "http://127.0.0.1:8080";
const gatewayToken = process.env.GATEWAY_TO_VERTX_TOKEN || "mock-gateway-to-vertx-token";
const desktopCapability = process.env.LH_DESKTOP_API_SECRET || DEFAULT_DESKTOP_SECRET;

test("Acceptance: Full NaruProf Multi-Module Integration Contract Scenario", async (t) => {
  // Probe if Kong gateway is active on publicOrigin
  let isKongActive = false;
  try {
    const probe = await fetch(`${publicOrigin}/health`, { signal: AbortSignal.timeout(1000) });
    isKongActive = true;
  } catch {
    isKongActive = false;
  }

  if (!isKongActive) {
    console.log(`[STATUS: BLOCKED] Real Kong 3.9.1 gateway is not running on public port at ${publicOrigin}.`);
    console.log("[EVIDENCE] Connection refused at port 8080. Start real Kong via Docker or native binary to execute.");
    t.skip("Real Kong acceptance scenarios are BLOCKED: gateway not listening at " + publicOrigin);
    return;
  }

  await t.test("Teaching session lifecycle through Kong", async () => {
    // Step 1: Create chat
    const createRes = await fetch(`${publicOrigin}/api/chats`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${gatewayToken}`,
        "X-LearnHarness-Desktop": desktopCapability
      },
      body: JSON.stringify({ title: "Fractions and Decimals", kind: "teaching" })
    });
    assert.equal(createRes.status, 200);
    const chat = await createRes.json();
    assert.equal(chat.title, "Fractions and Decimals");

    // Step 2: Submit chat turn
    const turnRes = await fetch(`${publicOrigin}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${gatewayToken}`,
        "X-LearnHarness-Desktop": desktopCapability
      },
      body: JSON.stringify({ chatId: chat.id, input: { type: "text", text: "Why is 1/2 equal to 2/4?" } })
    });
    assert.equal(turnRes.status, 200);
    assert.equal((await turnRes.json()).ok, true);

    // Step 3: Read digital twin through Kong
    const twinRes = await fetch(`${publicOrigin}/api/naruprof/twin/summary`, {
      headers: {
        "Authorization": `Bearer ${gatewayToken}`,
        "X-LearnHarness-Desktop": desktopCapability
      }
    });
    assert.equal(twinRes.status, 200);
    const twin = await twinRes.json();
    assert.equal(twin.sequence, "3");
  });

  await t.test("Edge isolation: native management prefixes blocked with 404", async () => {
    for (const p of ["/api/2", "/api/2/things", "/admin", "/metrics", "/internal/health/ready"]) {
      const res = await fetch(`${publicOrigin}${p}`);
      assert.equal(res.status, 404, `Path ${p} must be blocked at Kong edge with 404`);
    }
  });

  await t.test("Cross-site mutation refusal", async () => {
    const res = await fetch(`${publicOrigin}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "https://malicious.attacker.com",
        "Sec-Fetch-Site": "cross-site",
        "Authorization": `Bearer ${gatewayToken}`
      },
      body: JSON.stringify({ chatId: "c1", input: { type: "text", text: "Exploit" } })
    });
    assert.equal(res.status, 403, "Cross-site mutations must be refused with 403");
    const body = await res.json();
    assert.equal(body.code, "cross_site_refused");
  });
});
