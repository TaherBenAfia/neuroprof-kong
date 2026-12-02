#!/usr/bin/env node
/**
 * config/generate-config.mjs — Single-source Kong declarative config generator.
 *
 * Generates standalone (kong-1.0.yml), native (kong-native.yml), and integrated
 * (kong-integrated.yml) variants from a single template. The only differences
 * are the upstream URLs. All routing, precedence, buffering, limits, and health
 * checks are identical across variants.
 *
 * Usage:  node config/generate-config.mjs          (writes all three)
 *         node config/generate-config.mjs --check  (exits non-zero if drift detected)
 *
 * Fixes: F-01 (vault secret), F-02 (buffering), F-03 (precedence/drift),
 *        F-05 (health checks), F-06 (body limits), F-12 (prefix blocking).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const configDir = path.dirname(fileURLToPath(import.meta.url));

const VARIANTS = {
  "kong-1.0.yml": {
    upstreamVertxName: "api-stub",
    upstreamRendererName: "renderer-stub",
<<<<<<< HEAD
    vertxUrl: "http://api-stub:8081",
    rendererUrl: "http://renderer-stub:3000",
    vertxHealthTarget: "api-stub:8081",
    rendererHealthTarget: "renderer-stub:3000",
=======
    vertxUrl: "http://api-stub",
    rendererUrl: "http://renderer-stub",
    lbAlgorithm: "round-robin",
    vertxTargets: [
      { target: "api-stub:8081", weight: 100 },
      { target: "api-stub-2:8081", weight: 100 },
    ],
    rendererTargets: [
      { target: "renderer-stub:3000", weight: 100 },
    ],
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
  },
  "kong-native.yml": {
    upstreamVertxName: "vertx-native",
    upstreamRendererName: "renderer-native",
<<<<<<< HEAD
    vertxUrl: "http://127.0.0.1:8081",
    rendererUrl: "http://127.0.0.1:3000",
    vertxHealthTarget: "127.0.0.1:8081",
    rendererHealthTarget: "127.0.0.1:3000",
=======
    vertxUrl: "http://vertx-native",
    rendererUrl: "http://renderer-native",
    lbAlgorithm: "round-robin",
    vertxTargets: [
      { target: "127.0.0.1:8081", weight: 100 },
      { target: "127.0.0.1:8084", weight: 100 },
    ],
    rendererTargets: [
      { target: "127.0.0.1:3000", weight: 100 },
    ],
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
  },
  "kong-integrated.yml": {
    upstreamVertxName: "vertx",
    upstreamRendererName: "renderer",
    vertxUrl: "http://vertx:8081",
    rendererUrl: "http://renderer:3000",
<<<<<<< HEAD
    vertxHealthTarget: "vertx:8081",
    rendererHealthTarget: "renderer:3000",
  },
};

=======
    lbAlgorithm: "round-robin",
    vertxTargets: [
      { target: "vertx:8081", weight: 100 },
    ],
    rendererTargets: [
      { target: "renderer:3000", weight: 100 },
    ],
  },
};

function formatTargetsYaml(targets) {
  return targets
    .map((t) => `      - target: "${t.target}"\n        weight: ${t.weight}`)
    .join("\n");
}

>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
function generateConfig(variant) {
  return `_format_version: "3.0"
_transform: true

# F-01: Bearer injected via Kong vault env reference — resolved at runtime from environment
plugins:
  - name: naruprof-trust
    config:
      log_timing: true
      bearer: "{vault://env/GATEWAY_TO_VERTX_TOKEN}"
      internal_identity_headers:
        - X-NaruProf-Service
        - X-NaruProf-Agent
        - X-NaruProf-Internal

<<<<<<< HEAD
# F-05: Upstreams with active health probes (never inference routes)
upstreams:
  - name: ${variant.upstreamVertxName}
    targets:
      - target: "${variant.vertxHealthTarget}"
        weight: 100
=======
# F-05: Upstreams with native load balancing and active health probes (never inference routes)
upstreams:
  - name: ${variant.upstreamVertxName}
    algorithm: ${variant.lbAlgorithm || "round-robin"}
    slots: 10000
    targets:
${formatTargetsYaml(variant.vertxTargets)}
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
    healthchecks:
      active:
        healthy:
          interval: 5
          successes: 2
        unhealthy:
          interval: 5
          tcp_failures: 3
          http_failures: 3
        http_path: /internal/health/ready
        timeout: 3
        type: http
      passive:
        healthy:
          successes: 3
        unhealthy:
          tcp_failures: 3
          http_failures: 3
  - name: ${variant.upstreamRendererName}
<<<<<<< HEAD
    targets:
      - target: "${variant.rendererHealthTarget}"
        weight: 100
=======
    algorithm: ${variant.lbAlgorithm || "round-robin"}
    slots: 10000
    targets:
${formatTargetsYaml(variant.rendererTargets)}
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
    healthchecks:
      active:
        healthy:
          interval: 5
          successes: 2
        unhealthy:
          interval: 5
          tcp_failures: 3
          http_failures: 3
        http_path: /
        timeout: 3
        type: http
      passive:
        healthy:
          successes: 3
        unhealthy:
          tcp_failures: 3
          http_failures: 3

services:
  - name: vertx-api
    url: ${variant.vertxUrl}
    connect_timeout: 10000
    write_timeout: 300000
    read_timeout: 300000
    retries: 0
    routes:
      # F-12: Block native/management prefixes with path-segment anchored regexes
      # F-03: regex_priority 200 — highest, matched first
      - name: blocked-native-prefixes
        paths:
          - /admin
          - /metrics
          - /internal
          - /internal/
          - /api/2
          - /apiary-native
          - "~/admin(?:/.*)?$"
          - "~/metrics(?:/.*)?$"
          - "~/internal(?:/.*)?$"
          - "~/api/2(?:/.*)?$"
          - "~/apiary-native(?:/.*)?$"
        regex_priority: 200
        strip_path: false
        protocols:
          - http
          - https
        plugins:
          - name: request-termination
            config:
              status_code: 404
              message: '{"code":"native_path_blocked"}'

      # F-02: SSE event stream — disable response buffering, long read timeout
      # F-03: regex_priority 150 — above generic API routes
      - name: api-events-stream
        paths:
          - "~/api/events$"
        regex_priority: 150
        strip_path: false
        preserve_host: true
        protocols:
          - http
          - https
        response_buffering: false
        plugins:
          - name: request-size-limiting
            config:
              allowed_payload_size: 26

      # F-02: Per-chat stream — disable response buffering, long timeout for quiet lessons
      - name: api-chat-stream
        paths:
          - "~/api/chats/[^/]+/stream$"
        regex_priority: 150
        strip_path: false
        preserve_host: true
        protocols:
          - http
          - https
        response_buffering: false
        plugins:
          - name: request-size-limiting
            config:
              allowed_payload_size: 26

      # F-02: Side-chat streams
      - name: api-side-chat-stream
        paths:
          - "~/api/chats/[^/]+/side-chats/[^/]+$"
        regex_priority: 150
        strip_path: false
        preserve_host: true
        protocols:
          - http
          - https
        response_buffering: false
        plugins:
          - name: request-size-limiting
            config:
              allowed_payload_size: 26

      # F-02: Plugin document conversion — streaming response, streaming request body
      - name: api-plugin-documents
        paths:
          - "~/api/plugins/[^/]+/documents/markdown/?$"
        regex_priority: 150
        strip_path: false
        preserve_host: true
        protocols:
          - http
          - https
        response_buffering: false
        request_buffering: false
        plugins:
          - name: request-size-limiting
            config:
              allowed_payload_size: 26

      # F-02 + F-06: Graph import — large upload, streaming request body
      - name: api-graph-import
        paths:
          - "~/api/graph/import$"
        regex_priority: 150
        strip_path: false
        preserve_host: true
        protocols:
          - http
          - https
        request_buffering: false
        plugins:
          - name: request-size-limiting
            config:
              allowed_payload_size: 26

      # F-02 + F-06: Coverage extract — large upload
      - name: api-coverage-extract
        paths:
          - "~/api/graph/coverage/extract$"
        regex_priority: 150
        strip_path: false
        preserve_host: true
        protocols:
          - http
          - https
        request_buffering: false
        plugins:
          - name: request-size-limiting
            config:
              allowed_payload_size: 26

      # Integration contract: read-only Digital Twin summary via Vert.x
      - name: api-twin-summary
        paths:
          - "~/api/naruprof/twin/summary$"
        methods:
          - GET
        regex_priority: 120
        strip_path: false
        preserve_host: true
        protocols:
          - http
          - https
        response_buffering: false

      # Route inventory: plugin static binary assets
      - name: api-plugin-assets
        paths:
          - "~/api/plugins/[^/]+/assets/.+$"
        methods:
          - GET
        regex_priority: 120
        strip_path: false
        preserve_host: true
        protocols:
          - http
          - https
        response_buffering: false

      # F-03: Explicit exact match (response_buffering: false prevents buffering special/future branches)
      - name: api-exact
        paths:
          - "~/api$"
        regex_priority: 110
        strip_path: false
        preserve_host: true
        protocols:
          - http
          - https
        response_buffering: false
        plugins:
          - name: request-size-limiting
            config:
              allowed_payload_size: 26

      # F-03: Generic API catch-all — regex_priority 100 (response_buffering: false for SSE/NDJSON branches)
      - name: api-descendants
        paths:
          - "~/api(?:/.*)?$"
        regex_priority: 100
        strip_path: false
        preserve_host: true
        protocols:
          - http
          - https
        response_buffering: false
        plugins:
          - name: request-size-limiting
            config:
              allowed_payload_size: 26

  - name: renderer
    url: ${variant.rendererUrl}
    connect_timeout: 10000
    write_timeout: 300000
    read_timeout: 300000
    retries: 1
    routes:
      # F-03: Renderer catch-all — lowest priority (regex_priority 0)
      - name: renderer-catch-all
        paths:
          - /
        regex_priority: 0
        strip_path: false
        preserve_host: true
        protocols:
          - http
          - https
`;
}

const checkMode = process.argv.includes("--check");
const tailscaleMode = process.argv.includes("--tailscale");
const remotePeersMode = process.argv.includes("--remote-peers");
<<<<<<< HEAD
let drifted = false;

if (tailscaleMode || remotePeersMode) {
  const vertxUrl = process.env.VERTX_URL || `http://${process.env.VERTX_TARGET || "127.0.0.1:8081"}`;
  const rendererUrl = process.env.RENDERER_URL || `http://${process.env.RENDERER_TARGET || "127.0.0.1:3000"}`;
  const vertxTarget = new URL(vertxUrl).host;
  const rendererTarget = new URL(rendererUrl).host;
=======
const clusterMode = process.argv.includes("--cluster");
let drifted = false;

if (clusterMode) {
  const peer1Url = process.env.VERTX_PEER_1_URL || process.env.VERTX_URL || "http://vertx-peer-1:8081";
  const peer2Url = process.env.VERTX_PEER_2_URL || "http://vertx-peer-2:8081";
  const w1 = Number(process.env.VERTX_PEER_1_WEIGHT || 100);
  const w2 = Number(process.env.VERTX_PEER_2_WEIGHT || 100);
  const renderer1Url = process.env.RENDERER_URL || "http://renderer:3000";
  const renderer2Url = process.env.RENDERER_PEER_2_URL || "";
  const lbAlgorithm = process.env.LB_ALGORITHM || "round-robin";

  const vertxTargets = [{ target: new URL(peer1Url).host, weight: w1 }];
  if (peer2Url) {
    vertxTargets.push({ target: new URL(peer2Url).host, weight: w2 });
  }
  const rendererTargets = [{ target: new URL(renderer1Url).host, weight: 100 }];
  if (renderer2Url) {
    rendererTargets.push({ target: new URL(renderer2Url).host, weight: 100 });
  }

  const clusterContent = generateConfig({
    upstreamVertxName: "vertx-cluster",
    upstreamRendererName: "renderer-cluster",
    vertxUrl: "http://vertx-cluster",
    rendererUrl: "http://renderer-cluster",
    lbAlgorithm,
    vertxTargets,
    rendererTargets,
  });
  const clusterTarget = path.join(configDir, "kong-cluster.yml");
  fs.writeFileSync(clusterTarget, clusterContent, "utf8");
  console.log(`Generated: kong-cluster.yml (algorithm=${lbAlgorithm}, vertxTargets=${vertxTargets.map((t) => `${t.target}@${t.weight}`).join(",")})`);
  process.exit(0);
}

if (tailscaleMode || remotePeersMode) {
  const vertxUrl = process.env.VERTX_URL || `http://${process.env.VERTX_TARGET || "127.0.0.1:8081"}`;
  const peer2Url = process.env.VERTX_PEER_2_URL || "";
  const rendererUrl = process.env.RENDERER_URL || `http://${process.env.RENDERER_TARGET || "127.0.0.1:3000"}`;
  const vertxTargets = [{ target: new URL(vertxUrl).host, weight: Number(process.env.VERTX_PEER_1_WEIGHT || 100) }];
  if (peer2Url) {
    vertxTargets.push({ target: new URL(peer2Url).host, weight: Number(process.env.VERTX_PEER_2_WEIGHT || 100) });
  }
  const rendererTargets = [{ target: new URL(rendererUrl).host, weight: 100 }];
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
  const outName = remotePeersMode ? "kong-remote.yml" : "kong-tailscale.yml";
  const tsContent = generateConfig({
    upstreamVertxName: "vertx-remote",
    upstreamRendererName: "renderer-remote",
<<<<<<< HEAD
    vertxUrl: vertxUrl.replace(/\/+$/, ""),
    rendererUrl: rendererUrl.replace(/\/+$/, ""),
    vertxHealthTarget: vertxTarget,
    rendererHealthTarget: rendererTarget,
  });
  const tsTarget = path.join(configDir, outName);
  fs.writeFileSync(tsTarget, tsContent, "utf8");
  console.log(`Generated: ${outName} (vertx=${vertxUrl}, renderer=${rendererUrl})`);
=======
    vertxUrl: "http://vertx-remote",
    rendererUrl: "http://renderer-remote",
    lbAlgorithm: process.env.LB_ALGORITHM || "round-robin",
    vertxTargets,
    rendererTargets,
  });
  const tsTarget = path.join(configDir, outName);
  fs.writeFileSync(tsTarget, tsContent, "utf8");
  console.log(`Generated: ${outName} (vertx=${vertxTargets.map((t) => t.target).join(",")}, renderer=${rendererUrl})`);
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
  process.exit(0);
}

for (const [filename, variant] of Object.entries(VARIANTS)) {
  const content = generateConfig(variant);
  const target = path.join(configDir, filename);

  if (checkMode) {
    if (!fs.existsSync(target)) {
      console.error(`DRIFT: ${filename} does not exist`);
      drifted = true;
      continue;
    }
    const existing = fs.readFileSync(target, "utf8");
    if (existing !== content) {
      console.error(`DRIFT: ${filename} differs from generated template`);
      drifted = true;
    } else {
      console.log(`OK: ${filename}`);
    }
  } else {
    fs.writeFileSync(target, content, "utf8");
    console.log(`Generated: ${filename}`);
  }
}

if (checkMode && drifted) {
  console.error("\nRun 'node config/generate-config.mjs' to regenerate.");
  process.exit(1);
}
