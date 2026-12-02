import test from "node:test";
import assert from "node:assert/strict";
import { MockFaultController } from "../../mocks/common/mock-control.mjs";

test("Unit: MockFaultController failure injection and state management", async (t) => {
  const controller = new MockFaultController("test-service");

  await t.test("Initial state is clean", () => {
    const status = controller.getStatus();
    assert.equal(status.service, "test-service");
    assert.equal(status.activeFaults.status, null);
    assert.equal(status.activeFaults.latencyMs, 0);
    assert.equal(status.activeFaults.dropSocket, false);
    assert.equal(status.activeFaults.timeoutMs, 0);
    assert.equal(status.loggedRequestsCount, 0);
  });

  await t.test("Configures and resets faults", () => {
    controller.setFault({ status: 503, latencyMs: 150 });
    assert.equal(controller.getStatus().activeFaults.status, 503);
    assert.equal(controller.getStatus().activeFaults.latencyMs, 150);

    controller.reset();
    assert.equal(controller.getStatus().activeFaults.status, null);
    assert.equal(controller.getStatus().activeFaults.latencyMs, 0);
  });

  await t.test("Redacts sensitive headers in request logs", () => {
    const mockReq = {
      method: "POST",
      url: "/api/chat",
      headers: {
        authorization: "Bearer secret-token-value",
        "x-request-id": "req-12345",
        "x-learnharness-desktop": "top-secret-desktop-token",
        "content-type": "application/json"
      }
    };

    controller.logRequest(mockReq, 200, 15);
    const status = controller.getStatus();
    assert.equal(status.loggedRequestsCount, 1);
    const last = status.lastRequest;
    assert.equal(last.method, "POST");
    assert.equal(last.requestId, "req-12345");
    assert.equal(last.status, 200);
    assert.equal(last.safeHeaders["content-type"], "application/json");
    assert.equal(last.safeHeaders["authorization"], "[REDACTED]");
    assert.equal(last.safeHeaders["x-learnharness-desktop"], "[REDACTED]");
  });
});
