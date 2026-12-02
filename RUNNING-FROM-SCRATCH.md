# Running NaruProf Kong from Scratch — Live Demo & Milestone Guide

Here is the exact step-by-step procedure to demonstrate the Milestone 1 acceptance, the 4-pillar technical interface, and the Spring Boot launcher from scratch.

---

## 0. Prerequisites & Setup

Open your terminal (PowerShell or Bash) and navigate to the project directory:

```powershell
cd C:\Users\taher\Downloads\kong_naru\neuroprof-kong\naruprof-kong
```

*(Ensure JDK 21 is set if running the Java Spring Boot launcher)*:

```powershell
$env:JAVA_HOME = "C:\Users\taher\Downloads\jdk-21_windows-x64_bin\jdk-21.0.10"
```

---

## 1. Showing the Live Interactive Technical Interface (Recommended Demo)

This boots the single origin gateway (`:8080`) wired to all 4 modules (Vert.x `:8081`, Ditto `:8083`, NARU `:9090`, Renderer `:3000`).

### Step 1: Start the Gateway & Mock Platform
```powershell
npm run mock:start
```

**Expected terminal output:**
```text
================================================================================
Starting NaruProf Mock Platform Services...
================================================================================
Starting naru-mock on port 9090...
Starting ditto-mock on port 8083...
Starting vertx-mock on port 8081...
Starting renderer-mock on port 3000...
Starting kong-gateway-mock on port 8080...
[READY] naru-mock responding at http://127.0.0.1:9090/health
[READY] ditto-mock responding at http://127.0.0.1:8083/health
[READY] vertx-mock responding at http://127.0.0.1:8081/internal/health/ready
[READY] renderer-mock responding at http://127.0.0.1:3000/health
[READY] kong-gateway-mock responding at http://127.0.0.1:8080/health
================================================================================
All mock services are online and healthy.
GATEWAY_TO_VERTX_TOKEN: mock-gateway-to-vertx-token
```

### Step 2: Open the Interface in Your Browser

Open: **[http://127.0.0.1:8080/](http://127.0.0.1:8080/)**

### What to Demonstrate in the UI (The 4 Pillars):

- **Pillar 01 — Routes traffic:**
  - Click **Run Probe** on `Application API Route (/api/chats)` &rarr; Shows HTTP 200 forwarded through Vert.x to NARU with trust credentials injected.
  - Click **Run Probe** on `Digital Twin Read Route (/api/naruprof/twin/summary)` &rarr; Shows HTTP 200 with the exact Eclipse Ditto numeric string counters.
  - Click **Run Probe** on any reserved path (`/api/2`, `/admin`, `/metrics`, `/internal`) &rarr; Shows **HTTP 404 BLOCKED AT GATEWAY EDGE**.
- **Pillar 02 — Declarative configuration:**
  - Under **Live Stream Flush Monitor**, click **Start Event Stream** (`/api/events`) or **Per-Chat Stream** (`/api/chats/chat-1/stream`).
  - Show that **Frame 1 flushes immediately** with milliseconds latency while the connection remains open.
  - Click **Test 26 MiB Boundary** &rarr; Shows 25 MiB admitted; >26 MiB rejected with typed 413.
- **Pillar 03 — Launches the system:**
  - Shows the green status indicators and port assignments for all four modules (Kong `:8080`, Vert.x `:8081`, Ditto `:8083`, NARU `:9090`).
- **Pillar 04 — Runs end-to-end tests:**
  - Click **Run All End-to-End Scenarios** directly in the browser &rarr; Executes the entire 5-step lifecycle and turns all badges green.

---

## 2. Proving Milestone 1 Acceptance (Terminal Verification)

While the platform is running, open a second terminal and run the milestone acceptance test:

```powershell
cd C:\Users\taher\Downloads\kong_naru\neuroprof-kong\naruprof-kong
npm run acceptance
```

**Verified Terminal Output:**
```json
Running acceptance suite against http://127.0.0.1:8080
{
  "publicOrigin": "http://127.0.0.1:8080",
  "page": 200,
  "apiPost": 200,
  "events": 200,
  "stream": 200,
  "multipart": 200,
  "twin": 200,
  "status": "ALL_ACCEPTANCE_TESTS_PASSED"
}
```

### Run the Full 72-Test Automated Verification Suite:
```powershell
npm test
```

**Verified Output:**
```text
ℹ tests 72
ℹ suites 0
ℹ pass 72
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
```

---

## 3. Running the Standalone Milestone (With Stubs Only)

If you need to demonstrate Milestone 1 in complete isolation (only Kong + standalone stubs, zero external dependencies):

```powershell
# 1. Stop the mock platform (Ctrl+C in terminal 1)
# 2. Run standalone stub stack
npm run standalone

# 3. In terminal 2, execute the milestone acceptance suite:
npm run acceptance
```

---

## 4. Running the Spring Boot Application

To show that `naruprof-kong` is packaged as a Spring Boot 3.5.7 application using JDK 21 and Maven:

### Run Spring Boot JUnit Tests:
```powershell
npm run launcher:test
```

**Output:**
```text
[INFO] --- enforcer:3.5.0:enforce (enforce-jdk) @ naruprof-kong-launcher ---
[INFO] Rule 0: org.apache.maven.enforcer.rules.version.RequireJavaVersion passed
[INFO] Running org.naruprof.kong.GatewayConfigurationServiceTest
[INFO] Tests run: 4, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
```

### Run the Spring Boot App Live:
```powershell
npm run launcher:run
```

**Output:**
```text
  .   ____          _            __ _ _
 /\\ / ___'_ __ _ _(_)_ __  __ _ \ \ \ \
( ( )\___ | '_ | '_| | '_ \/ _` | \ \ \ \
 \\/  ___)| |_)| | | | | || (_| |  ) ) ) )
  '  |____| .__|_| |_|_| |_\__, | / / / /
 =========|_|==============|___/=/_/_/_/
 :: Spring Boot ::                (v3.5.7)

Tomcat started on port 8090 (http) with context path '/'
Validating Kong configuration: config\kong-native.yml
Kong gateway is already running and ready at http://127.0.0.1:8080
Started KongLauncherApplication in 3.037 seconds
```

---

## 5. Summary of Commands to Keep Handy

| Action | Command | What it Proves |
| :--- | :--- | :--- |
| **Launch Demo** | `npm run mock:start` | Boots all 4 modules and the `:8080` gateway for the browser UI |
| **Open UI** | `http://127.0.0.1:8080/` | Interactive console demonstrating the 4 Kong architectural pillars |
| **Milestone 1 Test** | `npm run acceptance` | Proves page serving, chat admission, and unbuffered SSE frame flushing |
| **All Tests (72/72)** | `npm test` | Complete automated verification of all contracts and route rules |
| **Declarative Config** | `npm run config:check` | Validates versioned DB-less YAML configurations without drift |
| **Spring Boot App** | `npm run launcher:test` | Proves Java 21 compilation, Maven enforcer, and Spring Boot lifecycle |

---

## 6. Architecture & Real Integration: Kong + Spring Boot

The Spring Boot application and the Kong gateway divide responsibilities according to the **Pyramid Architecture (§3.3)**:

```
+-------------------------------------------------------------------------------------------------------+
|  Spring Boot 3.5.7 Application (launcher/) — Java 21 / Port :8090                                     |
+-------------------------------------------------------------------------------------------------------+
|  1. Published Facade:     GatewayLifecycle (SmartLifecycle)                                           |
|  2. Internal Validation:  GatewayConfigurationService (validates DB-less YAML with process checks)   |
|  3. Process Management:   NativeKongAdapter (starts/stops Kong with explicit prefix & env secret)     |
|  4. Live Status API:      Spring Boot Actuator (:8090/actuator/health) & :8090/api/gateway/status     |
+-------------------------------------------------------------------------------------------------------+
                                           │ manages process & readiness
                                           ▼
+-------------------------------------------------------------------------------------------------------+
|  Kong Gateway 3.9.1 — Traffic Apex / Port :8080                                                       |
+-------------------------------------------------------------------------------------------------------+
|  1. Fast HTTP traffic forwarding, route priority (regex_priority 200 > 150 > 110 > 100 > 0)          |
|  2. naruprof-trust Lua plugin (token injection & caller identity stripping)                          |
|  3. Unbuffered SSE streaming & 26 MiB upload payload enforcement                                      |
+-------------------------------------------------------------------------------------------------------+
```

### Why the Division Exists (Per Specification)

1. **Separation of Concerns:**  
   The specification explicitly states:  
   > *"Keep control/configuration separate from the traffic path. Where Java is needed for distribution and lifecycle, provide a small Spring Boot composition with a published gateway lifecycle/configuration facade, an internal validation/lifecycle service and a native process/configuration adapter. Keep HTTP request forwarding inside Kong. Do not introduce a database for routes or give the gateway access to learning stores."*

2. **Spring Boot Holds the Lifecycle & Topology Apex:**  
   - Spring Boot (`NativeKongAdapter`) enforces that `GATEWAY_TO_VERTX_TOKEN` is present in the environment before any traffic starts.  
   - It validates the declarative configuration (`config/kong-native.yml`).  
   - It manages Kong's daemonized process (`kong start -c ... --prefix ...`), polls readiness on `:8100/status` or `:8080/health`, and executes clean shutdown (`kong quit --prefix ...`).  
   - It exposes the live gateway state through Spring Boot Actuator (`:8090/actuator/health`) and the status controller (`:8090/api/gateway/status`).

3. **Kong Holds the Fast Traffic Data Plane:**  
   High-throughput request forwarding, Lua header transformations, and unbuffered SSE frame flushing stay inside Kong on port 8080, avoiding Java garbage collection pauses or double-proxying overhead.

### Querying the Live Spring Boot Endpoints

1. **Spring Boot Actuator Health (`:8090/actuator/health`):**
   ```powershell
   curl -s http://127.0.0.1:8090/actuator/health
   # Returns: {"status":"UP"}
   ```

2. **Spring Boot Gateway Lifecycle Status (`:8090/api/gateway/status`):**
   ```powershell
   curl -s http://127.0.0.1:8090/api/gateway/status
   # Returns:
   # {
   #   "state": "running",
   #   "declarativeConfig": "config\\kong-native.yml",
   #   "publicOrigin": "http://127.0.0.1:8080",
   #   "error": null
   # }
   ```

3. **Spring Boot Automated JUnit Test Suite:**
   ```powershell
   npm run launcher:test
   # Passes all 4 tests with JDK 21 enforcer verified in 3.2 seconds
   ```

Both Kong (traffic apex on `:8080`) and Spring Boot (control & lifecycle apex on `:8090`) work together in full alignment with the architecture.
