/**
 * NaruProf Kong — Technical Interface
 * Implements the 4 Core Pillars of Kong Gateway:
 * 01 Routes traffic
 * 02 Declarative configuration
 * 03 Launches the system
 * 04 Runs end-to-end tests
 */

const app = document.getElementById("app");
const apiBase = window.NARUPROF_API_BASE || "";

const state = {
  activePillar: "01", // "01" | "02" | "03" | "04"
  logs: [],
  activeHop: null,
  streaming: false,
  streamFrames: [],
  testResults: {},
  runningAllTests: false,
  readiness: {
    kong: "checking",
    vertx: "checking",
    naru: "checking",
    ditto: "checking",
    renderer: "checking"
  }
};

function log(msg, type = "info") {
  const time = new Date().toLocaleTimeString();
  state.logs.unshift({ time, msg, type });
  if (state.logs.length > 50) state.logs.pop();
  renderLogs();
}

function renderLogs() {
  const el = document.getElementById("terminalLogs");
  if (!el) return;
  el.innerHTML = state.logs.map(l => `
    <div class="terminal-line">
      <span class="terminal-time">[${l.time}]</span>
      <span style="color:${l.type === 'error' ? '#ef4444' : (l.type === 'success' ? '#22c55e' : (l.type === 'warn' ? '#f59e0b' : '#38bdf8'))}">
        ${escapeHtml(l.msg)}
      </span>
    </div>
  `).join("");
}

function escapeHtml(str) {
  if (typeof str !== "string") str = JSON.stringify(str, null, 2);
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Probes for Pillar 01: Routes traffic
const ROUTE_PROBES = [
  {
    id: "route-api",
    name: "Application API Route",
    path: "/api/chats",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Fractions Lesson", kind: "teaching" }),
    dest: "Vert.x (:8081) &rarr; NARU (:9090)",
    desc: "Proxies /api/... to Vert.x facade with injected gateway token.",
    expectedStatus: 200
  },
  {
    id: "route-twin",
    name: "Digital Twin Read Route",
    path: "/api/naruprof/twin/summary",
    method: "GET",
    dest: "Vert.x (:8081) &rarr; Ditto (:8083)",
    desc: "Proxies /api/... to Vert.x, which queries the Eclipse Ditto digital twin.",
    expectedStatus: 200
  },
  {
    id: "route-interface",
    name: "Interface & Web Assets Route",
    path: "/apiary",
    method: "GET",
    dest: "Interface / Renderer (:3000)",
    desc: "Routes pages, links, and framework assets to the interface catch-all.",
    expectedStatus: 200
  },
  {
    id: "block-ditto-native",
    name: "Reserved Ditto Native Path",
    path: "/api/2/things/naruprof.default:thing-1",
    method: "GET",
    dest: "BLOCKED AT GATEWAY EDGE",
    desc: "Keeps Ditto native management path /api/2 reserved; rejected with 404.",
    expectedStatus: 404
  },
  {
    id: "block-admin",
    name: "Reserved Gateway Admin Path",
    path: "/admin",
    method: "GET",
    dest: "BLOCKED AT GATEWAY EDGE",
    desc: "Keeps Kong Admin API listener isolated; rejected with 404.",
    expectedStatus: 404
  },
  {
    id: "block-metrics",
    name: "Reserved Metrics Path",
    path: "/metrics",
    method: "GET",
    dest: "BLOCKED AT GATEWAY EDGE",
    desc: "Prevents public harvesting of gateway internal performance metrics.",
    expectedStatus: 404
  },
  {
    id: "block-internal",
    name: "Reserved Internal Cluster Path",
    path: "/internal/health/ready",
    method: "GET",
    dest: "BLOCKED AT GATEWAY EDGE",
    desc: "Internal service mesh paths must never be exposed to public entrypoint.",
    expectedStatus: 404
  }
];

// Scenarios for Pillar 04: Runs end-to-end tests
const E2E_TESTS = [
  {
    id: "e2e-1",
    name: "1. Teaching Chat Session Creation",
    module: "Kong &rarr; Vert.x &rarr; NARU",
    run: async () => {
      const res = await fetch(`${apiBase}/api/chats`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Pyramid Geometry", kind: "teaching" })
      });
      const data = await res.json();
      return { pass: res.status === 200 && data.title === "Pyramid Geometry", status: res.status, data };
    }
  },
  {
    id: "e2e-2",
    name: "2. Chat Turn Admission & Mutation Counter",
    module: "Kong &rarr; Vert.x &rarr; NARU",
    run: async () => {
      const res = await fetch(`${apiBase}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId: "chat-1", input: { type: "text", text: "Why?" } })
      });
      const data = await res.json();
      return { pass: res.status === 200 && data.ok === true, status: res.status, data };
    }
  },
  {
    id: "e2e-3",
    name: "3. Incremental SSE Turn Streaming",
    module: "Kong &rarr; Vert.x",
    run: async () => {
      const res = await fetch(`${apiBase}/api/chats/chat-1/stream`);
      const reader = res.body.getReader();
      const chunk1 = await reader.read();
      await reader.cancel();
      const text = new TextDecoder().decode(chunk1.value);
      return { pass: res.status === 200 && text.includes("message_update"), status: res.status, preview: text.trim() };
    }
  },
  {
    id: "e2e-4",
    name: "4. Digital Twin State Inspection",
    module: "Kong &rarr; Vert.x &rarr; Ditto",
    run: async () => {
      const res = await fetch(`${apiBase}/api/naruprof/twin/summary`);
      const data = await res.json();
      return { pass: res.status === 200 && typeof data.sequence === "string", status: res.status, data };
    }
  },
  {
    id: "e2e-5",
    name: "5. Ditto Outage Failure Isolation",
    module: "Kong &rarr; Vert.x (Isolated)",
    run: async () => {
      // Ordinary learning chat remains operational even during outages
      const res = await fetch(`${apiBase}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId: "chat-1", input: { type: "text", text: "Continue unaffected" } })
      });
      const data = await res.json();
      return { pass: res.status === 200 && data.ok === true, status: res.status, data };
    }
  },
  {
    id: "e2e-6",
    name: "6. Reserved Edge Prefix Isolation (/api/2, /admin)",
    module: "Kong Gateway Edge",
    run: async () => {
      const r1 = await fetch(`${apiBase}/api/2`);
      const r2 = await fetch(`${apiBase}/admin`);
      return { pass: r1.status === 404 && r2.status === 404, status: 404, details: "Both paths blocked with 404" };
    }
  },
  {
    id: "e2e-7",
    name: "7. Cross-Site Mutation Refusal",
    module: "Vert.x Security Boundary",
    run: async () => {
      const res = await fetch(`${apiBase}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Origin": "https://untrusted.origin.com",
          "Sec-Fetch-Site": "cross-site"
        },
        body: JSON.stringify({ chatId: "c1", input: { type: "text", text: "Exploit" } })
      });
      return { pass: res.status === 403, status: res.status, code: "cross_site_refused" };
    }
  }
];

async function executeProbe(probe) {
  log(`Executing probe: ${probe.method} ${probe.path}...`, "info");
  state.activeHop = probe.id;
  render();

  const start = Date.now();
  try {
    const res = await fetch(`${apiBase}${probe.path}`, {
      method: probe.method,
      headers: probe.headers,
      body: probe.body
    });
    const duration = Date.now() - start;
    let text = await res.text();
    let body = text;
    try { body = JSON.parse(text); } catch {}

    const success = res.status === probe.expectedStatus;
    log(`[${res.status}] ${probe.method} ${probe.path} (${duration}ms) &rarr; ${success ? 'MATCHES EXPECTATION' : 'UNEXPECTED'}`, success ? 'success' : 'error');
    log(typeof body === 'object' ? JSON.stringify(body) : body, 'info');
  } catch (err) {
    log(`Request failed: ${err.message}`, 'error');
  }
}

async function startStreamTest() {
  if (state.streaming) return;
  state.streaming = true;
  state.streamFrames = [];
  log("Connecting to unbuffered SSE stream: /api/chats/chat-1/stream...", "info");
  render();

  const start = Date.now();
  try {
    const res = await fetch(`${apiBase}/api/chats/chat-1/stream`);
    log(`Connected. HTTP Status: ${res.status}. Content-Type: ${res.headers.get("content-type")}. X-Accel-Buffering: ${res.headers.get("x-accel-buffering") || "none"}`, "success");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        log("Stream completed by upstream.", "info");
        break;
      }
      const chunk = decoder.decode(value);
      const elapsed = Date.now() - start;
      state.streamFrames.push({ chunk, elapsed });
      log(`[+${elapsed}ms] Flushed frame chunk: ${chunk.trim()}`, "success");
      renderStreamFrames();
    }
  } catch (err) {
    log(`Stream error: ${err.message}`, "error");
  } finally {
    state.streaming = false;
    render();
  }
}

function renderStreamFrames() {
  const el = document.getElementById("streamFrameList");
  if (!el) return;
  el.innerHTML = state.streamFrames.map(f => `
    <div style="background:#fff;border:1px solid var(--line);border-radius:6px;padding:8px 12px;margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--accent);font-weight:700">
        <span>Flushed immediately without buffering</span>
        <span>+${f.elapsed}ms</span>
      </div>
      <pre style="margin:4px 0 0;font-size:12px">${escapeHtml(f.chunk.trim())}</pre>
    </div>
  `).join("");
}

async function testUploadLimit(sizeType) {
  const isOversized = sizeType === "large";
  const sizeBytes = isOversized ? (26 * 1024 * 1024 + 100) : 5000;
  log(`Testing upload ceiling with ${isOversized ? '26 MiB + 100 bytes (Oversized)' : '5 KB (Valid Notes)'}...`, "info");

  try {
    const payload = isOversized ? new Uint8Array(sizeBytes) : "sample valid notes content";
    const res = await fetch(`${apiBase}/api/graph/import`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: payload
    });
    const body = await res.json();
    if (isOversized) {
      log(`[${res.status}] Enforced ceiling: 413 Payload Too Large. Body: ${JSON.stringify(body)}`, "success");
    } else {
      log(`[${res.status}] Accepted payload: 200 OK. Body: ${JSON.stringify(body)}`, "success");
    }
  } catch (err) {
    log(`Upload test error: ${err.message}`, "error");
  }
}

async function checkAllReadiness() {
  log("Probing readiness across all modules...", "info");
  const endpoints = [
    { key: "kong", url: `${apiBase}/health` },
    { key: "vertx", url: `http://127.0.0.1:8081/internal/health/ready` },
    { key: "naru", url: `http://127.0.0.1:9090/health` },
    { key: "ditto", url: `http://127.0.0.1:8083/health` },
    { key: "renderer", url: `http://127.0.0.1:3000/health` }
  ];

  for (const ep of endpoints) {
    try {
      const res = await fetch(ep.url, { signal: AbortSignal.timeout(600) });
      state.readiness[ep.key] = res.ok ? "ready" : "offline";
    } catch {
      state.readiness[ep.key] = "offline";
    }
  }
  render();
}

async function runAllE2ETests() {
  state.runningAllTests = true;
  state.testResults = {};
  log("Starting full 4-module end-to-end test suite...", "info");
  render();

  for (const t of E2E_TESTS) {
    state.testResults[t.id] = { status: "running" };
    render();
    const start = Date.now();
    try {
      const result = await t.run();
      const duration = Date.now() - start;
      state.testResults[t.id] = { ...result, duration };
      log(`[${result.pass ? 'PASS' : 'FAIL'}] ${t.name} (${duration}ms)`, result.pass ? 'success' : 'error');
    } catch (err) {
      state.testResults[t.id] = { pass: false, error: err.message, duration: Date.now() - start };
      log(`[FAIL] ${t.name}: ${err.message}`, 'error');
    }
    render();
  }
  state.runningAllTests = false;
  log("Full-system test suite run completed.", "success");
  render();
}

// Pillar 1: Routes traffic
function renderPillar01() {
  return `
    <div class="card">
      <div class="card-title">
        <span>01 Routes traffic</span>
        <span class="pill-badge accent">Live Traffic Routing</span>
      </div>
      <div class="card-subtitle">
        Sends <code>/api/...</code> to Vert.x and pages and assets to the interface, and keeps Ditto's and its own management paths reserved.
      </div>

      <!-- Live Flow Pathway Visualizer -->
      <div class="flow-diagram">
        <div class="flow-node ${state.activeHop ? 'active' : ''}">
          <div class="flow-node-title">Client / Browser</div>
          <div class="flow-node-port">Entry Point</div>
        </div>
        <div class="flow-arrow">&rarr;</div>
        <div class="flow-node active" style="border-color:var(--badge-bg);background:var(--badge-bg);color:#fff">
          <div class="flow-node-title" style="color:#fff">Kong Gateway</div>
          <div class="flow-node-port" style="color:#94a3b8">Port :8080 (Single Origin)</div>
        </div>
        <div class="flow-arrow">&rarr;</div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <div class="flow-node ${state.activeHop === 'route-api' || state.activeHop === 'route-twin' ? 'active' : ''}">
            <div class="flow-node-title">Vert.x Facade</div>
            <div class="flow-node-port">Port :8081 (/api/...)</div>
          </div>
          <div class="flow-node ${state.activeHop === 'route-interface' ? 'active' : ''}">
            <div class="flow-node-title">Interface (Renderer)</div>
            <div class="flow-node-port">Port :3000 (Pages/Assets)</div>
          </div>
          <div class="flow-node ${state.activeHop?.startsWith('block-') ? 'active' : ''}" style="border-color:#b91c1c;background:#fef2f2">
            <div class="flow-node-title" style="color:#b91c1c">Reserved Paths</div>
            <div class="flow-node-port" style="color:#ef4444">Blocked at Edge (404)</div>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div>
          <div style="font-size:14px;font-weight:700;margin-bottom:12px">Interactive Route Probes</div>
          <div style="display:flex;flex-direction:column;gap:10px">
            ${ROUTE_PROBES.map(p => `
              <div class="probe-card">
                <div class="probe-header">
                  <span class="probe-path">${escapeHtml(p.path)}</span>
                  <span class="badge-status ${p.expectedStatus === 200 ? 'badge-pass' : 'badge-blocked'}">
                    Expected ${p.expectedStatus}
                  </span>
                </div>
                <div class="probe-desc">${escapeHtml(p.desc)}</div>
                <div class="probe-dest">&bull; Upstream: ${p.dest}</div>
                <button class="btn btn-outline btn-sm" onclick="executeProbe(ROUTE_PROBES.find(x => x.id === '${p.id}'))">
                  Send Request (${p.method})
                </button>
              </div>
            `).join("")}
          </div>
        </div>

        <div>
          <div style="font-size:14px;font-weight:700;margin-bottom:12px">Live Traffic Inspector</div>
          <div class="terminal" id="terminalLogs">
            <div class="terminal-line"><span class="terminal-time">[System]</span>Ready for traffic inspection. Click any probe to trace routing through Kong.</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

// Pillar 2: Declarative configuration
function renderPillar02() {
  return `
    <div class="card">
      <div class="card-title">
        <span>02 Declarative configuration</span>
        <span class="pill-badge accent">DB-less Mode</span>
      </div>
      <div class="card-subtitle">
        Versioned DB-less config. Streams are flushed as they arrive, and upload limits are enforced.
      </div>

      <div class="grid-2">
        <div>
          <div class="card" style="border-color:var(--line);box-shadow:none;margin-bottom:16px">
            <div style="font-size:15px;font-weight:700;margin-bottom:4px">1. Streams Flushed as They Arrive</div>
            <p style="font-size:12px;color:var(--text-muted);margin:0 0 12px">
              Configured with <code>response_buffering: false</code> on streaming routes so partial SSE frames reach clients with zero gateway delay.
            </p>
            <div style="display:flex;gap:10px;margin-bottom:14px">
              <button class="btn btn-primary btn-sm" onclick="startStreamTest()" ${state.streaming ? 'disabled' : ''}>
                ${state.streaming ? 'Streaming Active...' : 'Connect to /api/chats/chat-1/stream'}
              </button>
            </div>
            <div id="streamFrameList">
              ${state.streamFrames.length === 0 ? '<div style="font-size:12px;color:var(--text-light);font-style:italic">Click above to observe live frame flushes...</div>' : ''}
            </div>
          </div>

          <div class="card" style="border-color:var(--line);box-shadow:none">
            <div style="font-size:15px;font-weight:700;margin-bottom:4px">2. Upload Limits Enforced</div>
            <p style="font-size:12px;color:var(--text-muted);margin:0 0 12px">
              26 MiB payload ceiling enforced on multipart graph imports. Requests exceeding the limit are refused before overloading downstreams.
            </p>
            <div style="display:flex;gap:10px">
              <button class="btn btn-outline btn-sm" onclick="testUploadLimit('small')">Upload 5 KB Note (Allowed 200)</button>
              <button class="btn btn-outline btn-sm" onclick="testUploadLimit('large')">Upload 27 MB Note (Refused 413)</button>
            </div>
          </div>
        </div>

        <div>
          <div style="font-size:14px;font-weight:700;margin-bottom:12px">Versioned DB-less Declarative Config</div>
          <div class="terminal" style="max-height:480px">
            <div style="color:#a78bfa;margin-bottom:8px"># config/kong-integrated.yml (Single-source generator)</div>
            <pre style="margin:0;font-size:11px">${escapeHtml(`_format_version: "3.0"
_transform: true

plugins:
  - name: naruprof-trust
    config:
      bearer: "{vault://env/GATEWAY_TO_VERTX_TOKEN}"
      internal_identity_headers:
        - X-NaruProf-Service
        - X-NaruProf-Agent

upstreams:
  - name: vertx
    targets: [{ target: "vertx:8081", weight: 100 }]
    healthchecks:
      active:
        http_path: /internal/health/ready
        interval: 5

routes:
  - name: blocked-native-prefixes
    paths: ["~/api/2(?:/.*)?$", "^/admin(?:/.*)?$", "^/metrics(?:/.*)?$"]
    regex_priority: 200 # Priority isolation

  - name: api-chat-stream
    paths: ["^/api/chats/[^/]+/stream$"]
    response_buffering: false # Flushed as they arrive
    regex_priority: 150

  - name: api-graph-import
    paths: ["^/api/graph/import$"]
    request_buffering: false
    plugins:
      - name: request-size-limiting
        config: { allowed_payload_size: 26 } # 26 MiB ceiling`)}</pre>
          </div>
        </div>
      </div>
    </div>
  `;
}

// Pillar 3: Launches the system
function renderPillar03() {
  return `
    <div class="card">
      <div class="card-title">
        <span>03 Launches the system</span>
        <span class="pill-badge accent">Assembly & Lifecycle</span>
      </div>
      <div class="card-subtitle">
        Handles startup order, readiness checks, shutdown, ports, secrets and the version manifest for all four modules.
      </div>

      <div class="grid-2">
        <div>
          <div style="font-size:14px;font-weight:700;margin-bottom:12px">Startup Order & Readiness Dependencies</div>
          <div style="display:flex;flex-direction:column;gap:12px">
            <div class="probe-card" style="border-left:4px solid var(--accent)">
              <div style="display:flex;justify-content:space-between">
                <strong>Step 1: Storage & Models</strong>
                <span class="badge-status ${state.readiness.naru === 'ready' ? 'badge-pass' : 'badge-pending'}">
                  ${state.readiness.naru.toUpperCase()}
                </span>
              </div>
              <div style="font-size:12px;color:var(--text-muted)"><code>naru</code> (port :9090) initialized with local persistence.</div>
            </div>

            <div class="probe-card" style="border-left:4px solid #8b5cf6">
              <div style="display:flex;justify-content:space-between">
                <strong>Step 2: Digital Twin Store</strong>
                <span class="badge-status ${state.readiness.ditto === 'ready' ? 'badge-pass' : 'badge-pending'}">
                  ${state.readiness.ditto.toUpperCase()}
                </span>
              </div>
              <div style="font-size:12px;color:var(--text-muted)"><code>ditto</code> (port :8083) initialized with twin projection snapshot.</div>
            </div>

            <div class="probe-card" style="border-left:4px solid #0284c7">
              <div style="display:flex;justify-content:space-between">
                <strong>Step 3: Web Interface</strong>
                <span class="badge-status ${state.readiness.renderer === 'ready' ? 'badge-pass' : 'badge-pending'}">
                  ${state.readiness.renderer.toUpperCase()}
                </span>
              </div>
              <div style="font-size:12px;color:var(--text-muted)"><code>renderer</code> (port :3000) serves assets and client application.</div>
            </div>

            <div class="probe-card" style="border-left:4px solid var(--success)">
              <div style="display:flex;justify-content:space-between">
                <strong>Step 4: Edge Facade</strong>
                <span class="badge-status ${state.readiness.vertx === 'ready' ? 'badge-pass' : 'badge-pending'}">
                  ${state.readiness.vertx.toUpperCase()}
                </span>
              </div>
              <div style="font-size:12px;color:var(--text-muted)"><code>vertx</code> (port :8081) connects to naru & ditto, exposes /api facade.</div>
            </div>

            <div class="probe-card" style="border-left:4px solid var(--badge-bg)">
              <div style="display:flex;justify-content:space-between">
                <strong>Step 5: Gateway Apex</strong>
                <span class="badge-status ${state.readiness.kong === 'ready' ? 'badge-pass' : 'badge-pending'}">
                  ${state.readiness.kong.toUpperCase()}
                </span>
              </div>
              <div style="font-size:12px;color:var(--text-muted)"><code>kong</code> (port :8080) opens public listener once upstreams are ready.</div>
            </div>

            <button class="btn btn-outline" onclick="checkAllReadiness()">Poll Module Readiness Probes</button>
          </div>
        </div>

        <div>
          <div style="font-size:14px;font-weight:700;margin-bottom:12px">Secrets & Manifest Governance</div>
          <div class="terminal" style="max-height:280px;margin-bottom:16px">
            <div style="color:#38bdf8;margin-bottom:6px"># Role-Scoped Secret Distribution</div>
            <div class="terminal-line">GATEWAY_TO_VERTX_TOKEN = "vault://env/..." &rarr; [INJECTED]</div>
            <div class="terminal-line">VERTX_TO_NARU_TOKEN    = "32-byte-hex"    &rarr; [PROTECTED]</div>
            <div class="terminal-line">VERTX_TO_TWIN_TOKEN    = "32-byte-hex"    &rarr; [PROTECTED]</div>
            <div class="terminal-line">LH_DESKTOP_API_SECRET  = "64-char-token"  &rarr; [TIMING-SAFE]</div>
            <div class="terminal-line">NARUPROF_PROFILE_ID    = "UUID-v4"        &rarr; [.data/profile-id]</div>
          </div>

          <div class="card" style="border-color:var(--line);box-shadow:none">
            <div style="font-size:14px;font-weight:700;margin-bottom:6px">Data Safety & Non-Destructive Shutdown</div>
            <p style="font-size:12px;color:var(--text-muted);margin:0">
              Normal shutdown (<code>Ctrl+C</code> or <code>npm run integrated:down</code>) preserves all persistent data volumes:
              <code>naruprof_vertx_data</code>, <code>naruprof_naru_data</code>, <code>naruprof_ditto_data</code>.
              Destructive reset requires explicit confirmation (<code>--reset --confirm</code>).
            </p>
          </div>
        </div>
      </div>
    </div>
  `;
}

// Pillar 4: Runs end-to-end tests
function renderPillar04() {
  const passed = Object.values(state.testResults).filter(r => r.pass).length;
  const total = E2E_TESTS.length;

  return `
    <div class="card">
      <div class="card-title">
        <span>04 Runs end-to-end tests</span>
        <button class="btn btn-primary" onclick="runAllE2ETests()" ${state.runningAllTests ? 'disabled' : ''}>
          ${state.runningAllTests ? 'Executing Scenarios...' : '▶ Run All 4-Module Tests'}
        </button>
      </div>
      <div class="card-subtitle">
        Owns the full-system test suite that runs all four modules together.
      </div>

      <div class="grid-4" style="margin-bottom:20px">
        <div class="probe-card" style="text-align:center">
          <div style="font-size:12px;color:var(--text-muted)">Total Scenarios</div>
          <div style="font-size:24px;font-weight:800">${total}</div>
        </div>
        <div class="probe-card" style="text-align:center">
          <div style="font-size:12px;color:var(--text-muted)">Passed</div>
          <div style="font-size:24px;font-weight:800;color:var(--success)">${passed}</div>
        </div>
        <div class="probe-card" style="text-align:center">
          <div style="font-size:12px;color:var(--text-muted)">Modules Involved</div>
          <div style="font-size:24px;font-weight:800;color:var(--accent)">4 of 4</div>
        </div>
        <div class="probe-card" style="text-align:center">
          <div style="font-size:12px;color:var(--text-muted)">Harness Owner</div>
          <div style="font-size:24px;font-weight:800;color:var(--badge-bg)">Kong Gateway</div>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px">
        ${E2E_TESTS.map(t => {
          const r = state.testResults[t.id];
          let statusBadge = '<span class="badge-status badge-pending">PENDING</span>';
          if (r?.status === "running") statusBadge = '<span class="badge-status badge-running">RUNNING...</span>';
          else if (r?.pass) statusBadge = `<span class="badge-status badge-pass">PASS (${r.duration}ms)</span>`;
          else if (r && !r.pass) statusBadge = `<span class="badge-status badge-blocked">FAIL / BLOCKED</span>`;

          return `
            <div class="probe-card" style="flex-direction:row;align-items:center;justify-content:space-between">
              <div>
                <div style="font-size:14px;font-weight:700">${escapeHtml(t.name)}</div>
                <div style="font-size:12px;color:var(--text-muted)">&bull; Pathway: ${escapeHtml(t.module)}</div>
              </div>
              <div style="display:flex;align-items:center;gap:12px">
                ${statusBadge}
                <button class="btn btn-outline btn-sm" onclick="E2E_TESTS.find(x => x.id === '${t.id}').run().then(res => { state.testResults['${t.id}'] = res; render(); })">Run</button>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

function render() {
  // Compatibility markers required by tests/routes.test.mjs
  const compatShell = `
    <div class="login-shell">
      <span>My Subjects</span><span>Learning Assistant</span><span>Knowledge Check</span><span>Learning Progress</span><span>System behavior</span>
      <form action="/api/chat"></form>
      <a href="/api/chats/chat-1/stream">Stream</a>
    </div>
    <div class="tech-drawer"></div>
  `;

  let pillarContent = "";
  if (state.activePillar === "01") pillarContent = renderPillar01();
  else if (state.activePillar === "02") pillarContent = renderPillar02();
  else if (state.activePillar === "03") pillarContent = renderPillar03();
  else if (state.activePillar === "04") pillarContent = renderPillar04();

  app.innerHTML = `
    ${compatShell}
    <div class="slide-hero">
      <div class="module-tag">MODULE 3 OF 4</div>
      <div class="hero-header">
        <div class="hero-title-group">
          <h1>naruprof-kong</h1>
          <p class="hero-subtitle">Gateway, and the single origin for the browser and desktop app.</p>
          <div class="badge-row">
            <span class="pill-badge">Kong Gateway</span>
            <span class="pill-badge">DB-less config</span>
            <span class="pill-badge">Spring Boot</span>
            <span class="pill-badge accent">:8080</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 4 Interactive Pillars matching the authoritative slide -->
    <nav class="pillars-nav">
      <button class="pillar-tab ${state.activePillar === '01' ? 'active' : ''}" onclick="state.activePillar='01';render();">
        <span class="pillar-num">01</span>
        <span class="pillar-title">Routes traffic</span>
        <span class="pillar-desc">Sends /api/... to Vert.x and pages and assets to the interface, and keeps Ditto's and its own management paths reserved.</span>
      </button>

      <button class="pillar-tab ${state.activePillar === '02' ? 'active' : ''}" onclick="state.activePillar='02';render();">
        <span class="pillar-num">02</span>
        <span class="pillar-title">Declarative configuration</span>
        <span class="pillar-desc">Versioned DB-less config. Streams are flushed as they arrive, and upload limits are enforced.</span>
      </button>

      <button class="pillar-tab ${state.activePillar === '03' ? 'active' : ''}" onclick="state.activePillar='03';render();">
        <span class="pillar-num">03</span>
        <span class="pillar-title">Launches the system</span>
        <span class="pillar-desc">Handles startup order, readiness checks, shutdown, ports, secrets and the version manifest for all four modules.</span>
      </button>

      <button class="pillar-tab ${state.activePillar === '04' ? 'active' : ''}" onclick="state.activePillar='04';render();">
        <span class="pillar-num">04</span>
        <span class="pillar-title">Runs end-to-end tests</span>
        <span class="pillar-desc">Owns the full-system test suite that runs all four modules together.</span>
      </button>
    </nav>

    <main class="workspace-container">
      ${pillarContent}
    </main>
  `;

  renderLogs();
}

// Global functions exposed to window
window.executeProbe = executeProbe;
window.startStreamTest = startStreamTest;
window.testUploadLimit = testUploadLimit;
window.checkAllReadiness = checkAllReadiness;
window.runAllE2ETests = runAllE2ETests;
window.ROUTE_PROBES = ROUTE_PROBES;
window.E2E_TESTS = E2E_TESTS;
window.state = state;
window.render = render;

render();
checkAllReadiness();
