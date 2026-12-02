# NaruProf Kong

High-performance API gateway and trust boundary for the NaruProf learning environment, powered by pinned Kong 3.9.1 DB-less and deterministic Node.js microservice mocks.

## Architecture

Kong acts as the single public entry point (`127.0.0.1:8080`) into the NaruProf system:
- **Routing**: Exact `/api` and descendant `/api/*` routes are proxied to the Vert.x API service (`:8081`). All other routes fall through to the renderer service (`:3000`).
- **Path Protection**: Native management prefixes (`/admin`, `/metrics`, `/internal`) and reserved `/api/2` routes are rejected with 404 at the edge with high regex priority (`regex_priority: 200`).
- **Trust Boundary (`naruprof-trust` plugin)**:
  - Strips external caller credentials (`Authorization`, `X-Forwarded-*`, `X-Kong-Request-Id`) and internal identity headers (`X-NaruProf-*`).
  - Injects runtime `Authorization: Bearer <token>` into requests forwarded to Vert.x using Kong vault env references (`{vault://env/GATEWAY_TO_VERTX_TOKEN}`).
  - Preserves client `Host`, `Origin`, and `Sec-Fetch-Site` headers for same-origin validation.
  - Passes through `X-LearnHarness-Desktop` capability headers to Vert.x.
  - Sanitises caller-provided `X-Request-ID` or generates a standard UUID.
- **Streaming & Buffering**:
  - `response_buffering: false` on SSE event stream (`/api/events`), chat streams (`/api/chats/*/stream`), and side-chats.
  - `request_buffering: false` on multipart note imports (`/api/graph/import`) and document markdown conversion.
  - 26 MiB payload ceiling for document and graph uploads; 1 MiB default for mutating JSON APIs.
- **Upstreams & Health Checks**:
  - Active HTTP healthchecks on `/internal/health/ready` (Vert.x) and `/health` (Renderer).
  - Passive circuit breaker checks; `retries: 0` on API mutations.

---

## Mock Platform Integration (Phase 3)

The repository provides an independent, realistic mock platform simulating all peer modules:

| Mock Service | Default Port | Responsibility |
| :--- | :---: | :--- |
| **Vert.x Mock** (`mocks/vertx/`) | `8081` | Edge API facade, gateway auth check, desktop capability, SSE streaming, dispatch to NARU and Ditto |
| **NARU Mock** (`mocks/naru/`) | `9090` | Cognitive learning engine, chat turn admission, multipart notes import (26 MiB limit), binary assets |
| **Ditto Mock** (`mocks/ditto/`) | `8083` | Digital twin facade, profile summary (`GET /internal/v1/profiles/{id}/summary`), native Things (`/api/2/things`) |
| **Renderer Mock** (`mocks/renderer/`) | `3000` | Static HTML application fixture and Technical Gateway Console |
| **Mock Fault Controller** (`mocks/common/`) | — | Deterministic failure injection (4xx/5xx codes, latency, timeouts, socket drops, malformed data, reset) |

Full endpoint mappings and route traversal documentation are available in [docs/MOCK-INTEGRATION-MAP.md](file:///c:/Users/taher/Downloads/kong_naru/neuroprof-kong/naruprof-kong/docs/MOCK-INTEGRATION-MAP.md).

### Running the Mock Platform

#### 1. Local Native Mocks (Node.js)
```powershell
# Start all 4 mock services concurrently with health polling
npm run mock:start
```

#### 2. Docker Compose Mock Stack (Real Kong 3.9.1 + All Mocks)
```powershell
# Start real Kong alongside all 4 mock containers
npm run mock:compose

# Graceful shutdown (preserves all named volumes)
npm run mock:down

# Destructive reset (only if explicitly purging volumes)
npm run integrated:reset
```

---

## Single-Source Configuration

The declarative configs for standalone (`kong-1.0.yml`), native (`kong-native.yml`), and integrated (`kong-integrated.yml`) modes are generated deterministically from `config/generate-config.mjs`:

```powershell
# Generate all three configuration files
npm run config:generate

# Verify no manual configuration drift has occurred
npm run config:check
```

---

## Automated Test Suites

The test harness is organized into modular suites:

```powershell
# Run the complete test suite (unit, behavioral, lint, integration, acceptance)
npm test

# Run isolated mock unit tests
npm run test:unit

# Run behavioral streaming and failure injection tests
npm run test:behavioral

# Run real Kong runtime integration tests (requires gateway active at :8080)
npm run test:integration

# Run multi-mock contract acceptance scenarios
npm run test:acceptance

# Check platform toolchain prerequisites
npm run verify
npm run verify:strict
```

---

### Standalone mock API endpoints

The API stub exposes diagnostic endpoints to verify Kong's forwarding and refusal semantics without external backends:

| Endpoint | Methods | Description |
| --- | --- | --- |
| `/api/mock/echo` | Any | Returns request method, query, received headers, and echoed body. |
| `/api/mock/status?code=...` | Any | Returns selected HTTP status (200, 201, 400, 409, 412, 422, 503). |
| `/api/mock/timeout?ms=1000` | Any | Delays response by specified milliseconds. |
| `/api/mock/close` | Any | Immediately destroys the socket connection without response. |
| `/api/test/accepted-posts` | GET | Diagnostic counter tracking accepted POST requests (verifies no retries). |
<<<<<<< HEAD
=======

---

## Native HTTPS, Two-Peer Load Balancing & Multi-Node DB-less Architecture

```text
CLIENT
  |
  v
KONG GATEWAY HTTPS (:8443 TLS / :8080 HTTP)  <-- [1] Kong-native TLS termination (KONG_SSL_CERT/KEY)
  |
  +---- KONG NODE 1 (:8080 / :8443)           <-- [2] Independent DB-less Kong 3.9.1 nodes
  |                                                   receiving identical config from
  +---- KONG NODE 2 (:8088 / :8444)           <-- [5] config/generate-config.mjs
           |
           v
       KONG UPSTREAM (round-robin, 10000 slots) <-- [3] Native Kong Upstream & Targets
        /         \                                 [4] Active (/internal/health/ready) +
       /           \                                    Passive healthchecks & failover
VERTX PEER 1    VERTX PEER 2
  (:8081)         (:8084)
```

### Key Architectural Notes & Limitations
1. **TLS Termination (Kong-Native):** Kong itself terminates TLS on `:8443` using `KONG_SSL_CERT` and `KONG_SSL_CERT_KEY` (no NGINX/HAProxy/Caddy SSL proxy). Run `npm run certs:generate` (OpenSSL) to generate dev self-signed certificates in gitignored `certs/`. For production, replace `certs/kong.crt` and `certs/kong.key` with a CA-issued certificate and restart/reload Kong.
   - **Sending HTTPS Requests (Dev Self-Signed Cert):** Both HTTP (`:8080`) and HTTPS (`:8443`) remain active by default (`ENABLE_HTTPS_REDIRECT=true` enables `301` HTTP→HTTPS redirect). For dev HTTPS requests, clients must trust `certs/kong.crt`:
     - `curl.exe --cacert certs/kong.crt https://127.0.0.1:8443/api/settings`
     - Node.js / scripts: set `NODE_EXTRA_CA_CERTS=certs/kong.crt`
     - Browser: accept the self-signed warning once (or import `certs/kong.crt` into OS Trusted Root CAs).
     - Production HTTPS-only: use a CA-issued cert and set `NARUPROF_PUBLIC_ORIGIN` / `LH_ALLOWED_HOSTS` to `https://...`.
2. **Backend Load Balancing & Failover:** Kong Upstreams (`algorithm: round-robin`) distribute `/api` and `/api/*` traffic across `vertx-peer-1` and `vertx-peer-2` with `retries: 0` on API mutations. Active (`/internal/health/ready`) and passive checks automatically exclude downed peers and resume when they recover.
3. **Multi-Node DB-less Kong (`kong-node-1`, `kong-node-2`):** Both nodes run `KONG_DATABASE=off` with identical generated YAML from `config/generate-config.mjs`. Because DB-less nodes do not share a database, updates must be regenerated and applied to both nodes.
4. **Gateway Node Ingress Limitation:** Two independent DB-less Kong nodes provide side-by-side node availability and horizontal capacity, but **do not** automatically distribute incoming client connections between `kong-node-1` and `kong-node-2` without an external L4/L7 ingress load balancer or DNS/client-side distribution.

---

## Kong vs. Alternative Gateway / Proxy Technologies

| Capability | Kong Gateway (`3.9.1` OSS) | NGINX | HAProxy | Traefik | Envoy |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **API Gateway Capabilities** | **Native** (routes, services, consumers, vaults, rate-limiting, request termination) | Basic reverse proxy; API mgmt requires Plus/NJS | L4/L7 proxy; minimal API-gateway features | Ingress/API router with middlewares | L7 proxy/data plane; control plane usually external |
| **Reverse Proxy & L4/L7 LB** | **Native** (OpenResty/Nginx core + Kong Upstreams/Targets, round-robin, least-conn, consistent-hashing) | **Native** (round-robin, least_conn, ip_hash; active checks require Plus) | **Native** (industry-leading L4/L7 LB & ACLs) | **Native** (weighted round-robin via dynamic providers) | **Native** (ring-hash, maglev, least-request, subsets) |
| **TLS Termination** | **Native** (`proxy_listen ... ssl`, `certificates`, `snis`, Vault/env certs) | **Native** (`ssl_certificate`, `ssl_protocols`) | **Native** (`bind ... ssl crt`) | **Native** (built-in Let's Encrypt ACME + static certs) | **Native** (SDS / file-based TLS contexts) |
| **Upstream Health Checks** | **Native** (active HTTP/HTTPS/TCP + passive circuit breaking in OSS) | Passive in OSS; active checks require NGINX Plus | **Native** (active `option httpchk` + passive `observe`) | **Native** (active HTTP checks) | **Native** (active healthchecks + outlier detection) |
| **HA & Clustering** | **DB-less multi-node** (shared declarative YAML); Traditional (PostgreSQL); Hybrid CP/DP (Enterprise/OSS subsets) | Independent stateless nodes; config via files/CI | Independent stateless nodes; peer stick-table sync | Independent nodes or K8s Ingress/CRD | Stateless data planes driven by xDS control plane |
| **Configuration Management** | Declarative YAML (`_format_version: "3.0"`), Admin API, Vaults | Static `nginx.conf` + includes | Static `haproxy.cfg` + Runtime API socket | Dynamic service discovery (Docker/K8s/Consul labels) | Static YAML or dynamic gRPC xDS APIs |
| **Plugin / Extension Model** | **Native Lua PDK** (`naruprof-trust`), Go/JS/Python plugin servers | C modules, NJS (JS), Lua via OpenResty | Lua (`haproxy-lua`), SPOE | Go plugins / Yaegi | C++ / Wasm filters |
| **Observability** | Structured logs, Prometheus/Status API (`:8100/status`), `X-Kong-*-Latency` | Access/error logs, stub_status | Stats page, Prometheus exporter | Prometheus, OTEL, access logs | Rich `/stats`, Prometheus, OpenTelemetry |
| **Typical Use Case** | API gateway with auth/trust plugins, route policies, and declarative config | High-speed static/web serving & simple reverse proxy | Ultra-high-throughput L4/L7 TCP/HTTP load balancing | Dynamic container/Kubernetes edge ingress | Service mesh sidecar & xDS-driven programmable edge |

**When to combine:** In production, Kong handles **API gateway policy, Lua trust plugins (`naruprof-trust`), TLS termination, and backend upstream load balancing** (`vertx-peer-1` / `vertx-peer-2`), while an external cloud L4 NLB / DNS round-robin or HAProxy/Keepalived VIP distributes client connections across `kong-node-1` and `kong-node-2`.
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
