/**
 * mocks/common/mock-control.mjs — Shared failure injection & diagnostic controller for NaruProf mocks.
 *
 * Provides deterministic simulation of:
 * - HTTP status codes: 400, 401, 403, 404, 409, 412, 413, 429, 500, 502, 503, 504
 * - Network faults: artificial latency, upstream timeout, connection refusal / socket drops
 * - Response faults: malformed JSON / corrupt wire bytes
 * - State management: query/header overrides and REST control endpoint with reset capability
 */
import http from "node:http";

export class MockFaultController {
  constructor(serviceName) {
    this.serviceName = serviceName;
    this.faults = {
      status: null,
      latencyMs: 0,
      dropSocket: false,
      timeoutMs: 0,
      malformed: false,
      unavailable: false
    };
    this.requestLog = [];
    this.maxLogs = 100;
  }

  setFault(faultConfig) {
    this.faults = { ...this.faults, ...faultConfig };
  }

  reset() {
    this.faults = {
      status: null,
      latencyMs: 0,
      dropSocket: false,
      timeoutMs: 0,
      malformed: false,
      unavailable: false
    };
  }

  getStatus() {
    return {
      service: this.serviceName,
      activeFaults: { ...this.faults },
      loggedRequestsCount: this.requestLog.length,
      lastRequest: this.requestLog[this.requestLog.length - 1] || null
    };
  }

  logRequest(req, status, durationMs) {
    const safeHeaders = { ...req.headers };
    // Redact sensitive headers
    for (const h of Object.keys(safeHeaders)) {
      if (/auth|token|secret|password|key|desktop/i.test(h)) {
        safeHeaders[h] = "[REDACTED]";
      }
    }

    const entry = {
      timestamp: new Date().toISOString(),
      service: this.serviceName,
      method: req.method,
      url: req.url,
      requestId: req.headers["x-request-id"] || null,
      status,
      durationMs,
      safeHeaders
    };

    this.requestLog.push(entry);
    if (this.requestLog.length > this.maxLogs) {
      this.requestLog.shift();
    }
  }

  /**
   * Evaluates request against active faults.
   * Returns true if request was handled/intercepted by a fault; false to proceed normally.
   */
  async handleFault(req, res) {
    const url = new URL(req.url, "http://127.0.0.1");

    // Internal mock control endpoints
    if (url.pathname === "/_mock/fault" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      try {
        const faultConfig = body ? JSON.parse(body) : {};
        this.setFault(faultConfig);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, activeFaults: this.faults }));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid JSON payload" }));
      }
      return true;
    }

    if (url.pathname === "/_mock/reset" && req.method === "POST") {
      this.reset();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, message: "Faults cleared" }));
      return true;
    }

    if (url.pathname === "/_mock/status" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(this.getStatus()));
      return true;
    }

    // Check request-scoped fault overrides (via X-Mock-Fault header or ?_mock_fault= param)
    const headerFault = req.headers["x-mock-fault"];
    const queryFault = url.searchParams.get("_mock_fault");
    const activeStatus = headerFault ? Number(headerFault) : (queryFault ? Number(queryFault) : this.faults.status);

    // Fault: Socket Drop / Connection Refusal
    if (this.faults.dropSocket || req.headers["x-mock-drop"] === "1") {
      this.logRequest(req, 0, 0);
      req.socket.destroy();
      return true;
    }

    // Fault: Latency
    const latency = Number(req.headers["x-mock-latency"] || this.faults.latencyMs);
    if (latency > 0) {
      await new Promise(r => setTimeout(r, latency));
    }

    // Fault: Timeout (hangs indefinitely or until client disconnects)
    if (this.faults.timeoutMs > 0 || req.headers["x-mock-timeout"]) {
      const wait = Number(req.headers["x-mock-timeout"]) || this.faults.timeoutMs || 30000;
      await new Promise(r => setTimeout(r, wait));
      res.writeHead(504, { "Content-Type": "application/json", "X-Mock-Service": this.serviceName });
      res.end(JSON.stringify({ code: "upstream_timeout", error: "Simulated mock timeout" }));
      this.logRequest(req, 504, wait);
      return true;
    }

    // Fault: Service Unavailable (503)
    if (this.faults.unavailable) {
      res.writeHead(503, { "Content-Type": "application/json", "X-Mock-Service": this.serviceName });
      res.end(JSON.stringify({ code: "service_unavailable", error: `${this.serviceName} is unavailable` }));
      this.logRequest(req, 503, latency);
      return true;
    }

    // Fault: Malformed response
    if (this.faults.malformed || req.headers["x-mock-malformed"] === "1") {
      res.writeHead(200, { "Content-Type": "application/json", "X-Mock-Service": this.serviceName });
      res.end("{ invalid json string content ::: corrupt");
      this.logRequest(req, 200, latency);
      return true;
    }

    // Fault: Specific Status Code Simulation
    if (activeStatus && activeStatus >= 400 && activeStatus <= 599) {
      const statusBody = {
        code: `simulated_${activeStatus}`,
        status: activeStatus,
        service: this.serviceName,
        message: `Injected mock failure ${activeStatus}`
      };
      res.writeHead(activeStatus, { "Content-Type": "application/json", "X-Mock-Service": this.serviceName });
      res.end(JSON.stringify(statusBody));
      this.logRequest(req, activeStatus, latency);
      return true;
    }

    return false;
  }
}
