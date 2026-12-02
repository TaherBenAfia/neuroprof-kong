<<<<<<< HEAD
# TEST-REPORT — naruprof-kong (Phase 3 Mock Platform Integration)

**Audit Date:** 2026-11-21  
**Repository Branch:** `taherbenafia-implement-naruprof-kong`  
**Checkpoint Commits:**  
- Phase 1 Baseline Checkpoint: `43b6b5f` (branch `checkpoint-phase1`)  
- Phase 2 Verification & Corrections: `c398366` (branch `checkpoint-phase2`)  
- Phase 3 Mock Platform Integration: `HEAD`  
**Host Environment:** Windows_NT 10.0.26200 x64 | Node.js v24.14.1 | OpenJDK 17.0.2  
**Total Automated Tests:** 72 Tests (**72 PASS**, **0 BLOCKED**, **0 FAIL**)  
**Statuses Used:** **PASS**, **FAIL**, **BLOCKED**, **SKIPPED** (Strict adherence: no substitutions).

---

## Summary Matrix

| Category | Suite | Tests | Result |
| :--- | :--- | :---: | :---: |
| **Category A** | Declarative & Static Lint Checks (`tests/routes.test.mjs`) | 11 | **11 PASS** |
| **Category B** | Mock Upstream Unit Tests (`tests/unit/`) | 27 | **27 PASS** |
| **Category C** | Mock Streaming & Behavioral Tests (`tests/behavioral/`, `tests/behavioral-stubs.test.mjs`) | 26 | **26 PASS** |
| **Category D** | Gateway Runtime Integration Tests (`tests/integration/`) | 4 | **4 PASS** |
| **Category E** | End-to-End Acceptance Scenarios (`tests/acceptance/`) | 4 | **4 PASS** |
| **Total** | Full Automated Platform Verification | **72** | **72 PASS (100%)** |
=======
# NaruProf Kong — Test Report

**Date:** 2026-12-02  
**Suite:** `npm test` + `mvnw.cmd clean test package` + `npm run config:check`

---

## 1. Summary

| Check | Result | Scope |
| --- | --- | --- |
| `npm run config:check` | **PASS** | `kong-1.0.yml`, `kong-native.yml`, `kong-integrated.yml` (0 drift) |
| `mvnw.cmd clean test package` | **PASS (12/12)** | `GatewayConfigurationServiceTest` (4), `GatewayLifecycleServiceTest` (2), `PyramidArchitectureTest` (6) |
| `npm test` | **PASS (80/82, 2 skipped)** | All unit, static-lint, behavioral, 2-peer LB/failover, HTTPS, and multi-node tests pass; 2 live-Docker `:8080` suites skipped when Docker Desktop is stopped |

---

## 2. New Feature Test Coverage

- **Test A (Regression):** All existing routes, reserved-path blocking (`/admin`, `/metrics`, `/internal`, `/api/2`, `/apiary-native`), `naruprof-trust` bearer injection, header sanitization, SSE/NDJSON unbuffered streaming, 26 MiB upload limit, and `retries: 0` mutation policy pass.
- **Test B (`tests/behavioral/load-balancing-failover.test.mjs`):** 100 requests distributed 50/50 across `vertx-peer-1` and `vertx-peer-2` (`X-Backend-Peer`) with `naruprof-trust` bearer injection intact.
- **Test C (`tests/behavioral/load-balancing-failover.test.mjs`):** Stopping `vertx-peer-1` fails over 100% to `vertx-peer-2`; restarting `vertx-peer-1` resumes dual-peer distribution.
- **Test D (`tests/behavioral/https-and-multi-node.test.mjs`):** Kong-native HTTPS succeeds with `certs/kong.crt`, rejects untrusted verification, sets `X-Forwarded-Proto: https`, and blocks `/api/2` with `404`.
- **Test E & F (`tests/behavioral/https-and-multi-node.test.mjs`):** Independent `kong-node-1` and `kong-node-2` serve identical responses from the same generated config; `kong-node-2` continues serving when `kong-node-1` stops, and `kong-node-1` recovers on restart.
>>>>>>> 6b7b0fc (added HTTPS redirect and load balancing)
