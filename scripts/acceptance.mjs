import assert from "node:assert/strict";

const publicOrigin = process.env.NARUPROF_PUBLIC_ORIGIN || "http://127.0.0.1:8080";
const browserOrigin = process.env.NARUPROF_BROWSER_ORIGIN || "http://127.0.0.1:8080";
const gatewayToken = process.env.GATEWAY_TO_VERTX_TOKEN || "naruprof-local-stub-secret";
const desktopCapability = process.env.LH_DESKTOP_API_SECRET || "naruprof-local-stub-secret-desktop-token-at-least-64-characters-long-for-valid-verification";

async function request(path, init = {}) {
  const headers = { ...init.headers };
  if (!headers["X-LearnHarness-Desktop"] && !headers["Origin"] && !headers["Sec-Fetch-Site"] && !headers["authorization"]) {
    headers["X-LearnHarness-Desktop"] = desktopCapability;
  }
  const response = await fetch(publicOrigin + path, { ...init, headers });
  const text = await response.text();
  let body = text;
  try { body = text ? JSON.parse(text) : null; } catch {}
  return { response, text, body };
}

console.log("Running acceptance suite against", publicOrigin);

const page = await request("/");
assert.equal(page.response.status, 200);
assert.match(page.text, /NaruProf Kong/);

const apiary = await request("/apiary");
assert.equal(apiary.response.status, 200);
assert.match(apiary.text, /NaruProf Kong/);

const blocked = await request("/api/2");
assert.equal(blocked.response.status, 404);

const browserPost = await request("/api/chat", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Origin": browserOrigin,
    "Sec-Fetch-Site": "same-origin"
  },
  body: JSON.stringify({ chatId: "chat-1", input: { type: "text", text: "Why?" } })
});
assert.equal(browserPost.response.status, 200);
assert.equal(browserPost.body.ok, true);

const acceptedCount = await request("/api/test/accepted-posts");
assert.equal(acceptedCount.response.status, 200);
assert.ok(acceptedCount.body.acceptedPosts >= 1);

const overlap = await request("/api/chat", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${gatewayToken}`,
    "X-LearnHarness-Desktop": desktopCapability
  },
  body: JSON.stringify({ chatId: "chat-1", input: { type: "text", text: "Overlap" } })
});
assert.equal(overlap.response.status, 409);
assert.equal(overlap.body.code, "overlapping_turn");

const desktopPost = await request("/api/chat", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-LearnHarness-Desktop": desktopCapability
  },
  body: JSON.stringify({ chatId: "chat-desktop", input: { type: "text", text: "Hi" } })
});
assert.equal(desktopPost.response.status, 200);

// F-02: SSE events stream verification
const events = await fetch(publicOrigin + "/api/events", { headers: { Accept: "text/event-stream" } });
assert.equal(events.status, 200);
assert.equal(events.headers.get("content-type")?.startsWith("text/event-stream"), true);
const reader = events.body.getReader();
const first = await reader.read();
assert.ok(new TextDecoder().decode(first.value).includes("activity"));
await reader.cancel();

// F-02: Per-chat stream verification
const stream = await fetch(publicOrigin + "/api/chats/chat-1/stream");
assert.equal(stream.status, 200);
const streamReader = stream.body.getReader();
let streamAccum = "";
while (true) {
  const { done, value } = await streamReader.read();
  if (done) break;
  streamAccum += new TextDecoder().decode(value);
}
assert.ok(streamAccum.includes("[DONE]"));

const multipart = new FormData();
multipart.set("files", new Blob(["hello"], { type: "text/plain" }), "notes.txt");
multipart.set("paths", "notes.txt");
const importResult = await request("/api/graph/import", { method: "POST", body: multipart });
assert.equal(importResult.response.status, 200);
assert.equal(importResult.body.results[0].ok, true);

const oversized = new FormData();
oversized.set("files", new Blob([new Uint8Array(26 * 1024 * 1024 + 1)], { type: "text/plain" }), "oversized.txt");
oversized.set("paths", "oversized.txt");
const oversizedResult = await request("/api/graph/import", { method: "POST", body: oversized });
assert.equal(oversizedResult.response.status, 413);

const twin = await request("/api/naruprof/twin/summary");
assert.ok(twin.response.status === 200 || twin.response.status === 503);
if (twin.response.status === 503) {
  assert.equal(twin.body.code, "twin_unavailable");
} else {
  assert.equal(twin.response.status, 200);
}

const stale = await request("/api/chats/stale", { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } });
assert.equal(stale.response.status, 412);
assert.equal(stale.body.code, "stale_plugin_submission");

const unavailable = await request("/api/config-unavailable");
assert.equal(unavailable.response.status, 503);
assert.equal(unavailable.body.code, "models_not_configured");

const binary = await request("/api/chats/assets/binary");
assert.equal(binary.response.status, 200);
assert.equal(binary.response.headers.get("content-type"), "application/octet-stream");

for (const path of ["/admin", "/metrics", "/internal/health/live", "/api/2", "/api/2/", "/apiary-native"]) {
  const blockedPath = await request(path);
  assert.equal(blockedPath.response.status, 404);
}

const reattached = await fetch(publicOrigin + "/api/chats/chat-1/stream");
assert.equal(reattached.status, 200);
assert.ok((await reattached.text()).includes("[DONE]"));

const echo = await request("/api/echo?first=1&second=a&second=b");
assert.equal(echo.response.status, 200);
assert.equal(echo.body.query.first, "1");
assert.deepEqual(echo.body.query.second, "b");

const pluginAsset = await request("/api/plugins/demo/assets/app.js");
assert.equal(pluginAsset.response.status, 200);
assert.equal(pluginAsset.response.headers.get("content-type")?.startsWith("application/javascript"), true);

const pluginDocument = await request("/api/plugins/demo/documents/markdown/", {
  method: "POST",
  headers: {
    "Content-Type": "text/markdown",
    "X-LearnHarness-Desktop": desktopCapability
  },
  body: "# Fixture\n"
});
assert.equal(pluginDocument.response.status, 200);
assert.equal(pluginDocument.response.headers.get("x-accel-buffering"), "no");

const mockEcho = await request("/api/mock/echo?first=1&second=a&second=b", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": "Bearer caller-secret",
    "X-LearnHarness-Desktop": desktopCapability,
    "X-NaruProf-Service": "caller-service"
  },
  body: '{"hello":true}'
});
assert.equal(mockEcho.response.status, 200);
assert.equal(mockEcho.body.method, "POST");
assert.equal(mockEcho.body.path, "/api/mock/echo");
assert.equal(mockEcho.body.contentType, "application/json");
assert.equal(mockEcho.body.body, '{"hello":true}');
assert.equal(mockEcho.body.query.first, "1");
assert.deepEqual(mockEcho.body.query.second, "b");

for (const code of [200, 201, 400, 409, 412, 422, 503]) {
  const mockStatus = await request(`/api/mock/status?code=${code}`);
  assert.equal(mockStatus.response.status, code);
  assert.equal(mockStatus.body.status, code);
}

const postsBeforeClose = await request("/api/test/accepted-posts");
try {
  await fetch(publicOrigin + "/api/mock/close", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-LearnHarness-Desktop": desktopCapability
    },
    body: '{"accepted":true}'
  });
} catch {}
await new Promise(resolve => setTimeout(resolve, 100));
const postsAfterClose = await request("/api/test/accepted-posts");
assert.equal(postsAfterClose.body.acceptedPosts, postsBeforeClose.body.acceptedPosts + 1);

const crossSite = await request("/api/chat", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Origin": "https://unrelated.example",
    "Sec-Fetch-Site": "cross-site"
  },
  body: JSON.stringify({ chatId: "chat-1", input: { type: "text", text: "Blocked" } })
});
assert.equal(crossSite.response.status, 403);
assert.equal(crossSite.body.code, "cross_site_refused");

console.log(JSON.stringify({
  publicOrigin,
  page: page.response.status,
  apiPost: browserPost.response.status,
  events: 200,
  stream: 200,
  multipart: 200,
  twin: twin.response.status,
  status: "ALL_ACCEPTANCE_TESTS_PASSED"
}, null, 2));
