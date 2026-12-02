# NaruProf KONG

Edge gateway and trust boundary for the NaruProf learning environment. Kong 3.9.1 runs DB-less behind the bundled `naruprof-trust` plugin and fronts the Vert.x API, renderer, NARU and Ditto peers. Single-source declarative configs keep routing, streaming, limits and health checks identical across standalone, native, integrated, cluster and remote deployments. [Kong endpoints](docs/KONG-DOC.md) · [Platform manifest](manifest.json)

| Component | Version |
| --- | --- |
| NaruProf Kong | 1.0.0 |
| Kong Gateway | 3.9.1, pinned image `kong:3.9.1` |
| naruprof-trust | 1.1.0 |
| Node.js mocks | `24.11.1-alpine` in containers, 18+ on the host |
| Java launcher | 21 LTS minimum |
| Declarative format | 3.0 |
| Integration contract | `integration-v1` |

## Entry point and routes

Kong listens on `http://127.0.0.1:8080` and, in the Docker modes, terminates TLS on `:8443` through `KONG_SSL_CERT` and `KONG_SSL_CERT_KEY`. A second DB-less node can run on `:8088` and `:8444` with the same generated config. Exact `/api` and descendant `/api/*` requests proxy to the Vert.x upstream; every other path falls through to the renderer upstream. `/admin`, `/metrics`, `/internal`, `/api/2` and `/apiary-native` are matched first with `regex_priority: 200` and answered with `404 {"code":"native_path_blocked"}`.

The `naruprof-trust` plugin removes caller `Authorization`, `X-Forwarded-*`, `X-Kong-Request-Id` and the `X-NaruProf-*` identity headers, preserves `Host`, `Origin`, `Sec-Fetch-Site` and `X-LearnHarness-Desktop`, and injects `Authorization: Bearer {vault://env/GATEWAY_TO_VERTX_TOKEN}` for Vert.x. SSE routes (`/api/events`, `/api/chats/{id}/stream` and side-chats) disable response buffering; multipart imports and document conversion disable request buffering. Upload routes accept 26 MiB, mutating JSON APIs default to 1 MiB, and API mutations use `retries: 0`. A missing `GATEWAY_TO_VERTX_TOKEN` yields `503 {"code":"gateway_unconfigured"}`, and an oversized body yields `413`.

Kong Upstreams distribute Vert.x traffic round-robin with active probes on `/internal/health/ready` and passive failover. The generated configs carry two Vert.x targets in standalone and native, one in integrated, and `vertx-peer-1` plus `vertx-peer-2` in cluster. Renderer traffic uses an active probe on `/`. The status listener is `127.0.0.1:8100/status` and the Admin API is `127.0.0.1:8001`. The Spring Boot launcher on `127.0.0.1:8090` exposes `/actuator/health`, `/api/gateway/status`, `/api/gateway/upstreams` and `/api/gateway/cluster`. Two independent DB-less nodes provide side-by-side availability and capacity, but they do not distribute client connections without an external L4/L7 ingress or DNS-based fan-out.

## Build and launch

Use Node.js 18 or newer. Native mode needs Kong 3.9.1 on `PATH`; the Docker modes need Docker. Run from this directory.

```
npm run standalone
npm run integrated
npm run remote-peers
```

`npm run standalone` starts the API and renderer stubs, then Kong from `config/kong-native.conf`, and falls back to the in-repo gateway mock when a native Kong binary is unavailable. `npm run integrated` brings up `docker-compose.integrated.yml` with the real peer images. `npm run remote-peers` starts only the local Kong container and connects to peers already running at `VERTX_URL`, `RENDERER_URL`, `NARU_HTTP_URL` and `TWIN_URL`. Set `GATEWAY_TO_VERTX_TOKEN` before remote-peers mode; it has no fallback there.

Shut down the integrated stack with `npm run integrated:down`, which preserves every named volume. `npm run integrated:reset` removes the volumes and the stored profile identity, and the launcher refuses to proceed unless `--confirm` is present; the npm script supplies it. For HTTPS in the Docker modes, run `npm run certs:generate` to create `certs/kong.crt` and `certs/kong.key`, then trust `certs/kong.crt` in the client. Production deployments should replace both files with a CA-issued certificate.

## Mock platform

`npm run mock:start` runs the Vert.x, NARU, Ditto and renderer mocks with health polling on ports 8081, 9090, 8083 and 3000. `npm run mock:compose` runs the same platform with real Kong 3.9.1 in containers; `npm run mock:down` stops it. The shared `MockFaultController` injects deterministic 4xx and 5xx responses, latency, timeouts, socket drops and malformed payloads.

The standalone API stub answers `/api/mock/echo` with the request method, query, headers and body; `/api/mock/status` with a chosen status; `/api/mock/timeout` with a delay; `/api/mock/close` by dropping the socket; and `/api/test/accepted-posts` with the accepted POST count. These probes verify forwarding, refusal, streaming and no-retry semantics without external backends.

## Configuration

The standalone, native and integrated declarative files are generated from `config/generate-config.mjs`, which holds the routing table, prefix blocks, buffering flags, payload limits and health checks in one template. Run `npm run config:generate` to write all three, and `npm run config:check` to fail on drift. `npm run config:cluster` writes `config/kong-cluster.yml` from `VERTX_PEER_1_URL`, `VERTX_PEER_2_URL`, peer weights and `LB_ALGORITHM`. Remote mode regenerates `config/kong-remote.yml` from the configured peer URLs.

## Verification

`npm test` executes the unit, behavioral, integration and acceptance suites. `npm run test:unit` covers Lua plugin registration, edge normalization and streaming, the fault controller and each mock contract. `npm run test:behavioral` covers SSE reattachment, failure injection, two-peer failover, native HTTPS and multi-node config consistency. `npm run test:integration` exercises the real Kong gateway and plugin, and `npm run test:acceptance` drives the multi-module contract end to end. `npm run verify` reports the toolchain; `npm run verify:strict` fails when Kong 3.9.1 is missing.

The suites that need a live gateway at `127.0.0.1:8080` or Docker are environment-dependent; run `npm run standalone` or `npm run mock:compose` first. Static route lint and mock unit tests run without either.
