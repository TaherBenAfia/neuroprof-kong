local trust = {
  PRIORITY = 1000,
  VERSION = "1.1.0",
}

-- F-08: Sanitise caller-supplied request ID (alphanumeric, dot, dash, underscore; max 64 chars)
local REQUEST_ID_PATTERN = "^[A-Za-z0-9._%-]+$"
local REQUEST_ID_MAX_LEN = 64

local function sanitize_request_id(raw)
  if not raw or raw == "" then
    return require("kong.tools.uuid").uuid()
  end
  if #raw > REQUEST_ID_MAX_LEN or not raw:match(REQUEST_ID_PATTERN) then
    return require("kong.tools.uuid").uuid()
  end
  return raw
end

-- F-09: Strip external identity and forwarding metadata on ALL routes (not just /api)
local function strip_external_metadata(conf)
  -- Always strip caller Authorization and forwarding metadata at the edge
  kong.service.request.clear_header("Authorization")
  kong.service.request.clear_header("X-Forwarded-For")
  kong.service.request.clear_header("X-Forwarded-Proto")
  kong.service.request.clear_header("X-Forwarded-Host")
  kong.service.request.clear_header("X-Forwarded-Port")
  kong.service.request.clear_header("X-Kong-Request-Id")
  kong.service.request.clear_header("X-LearnHarness-Desktop")

  -- Strip configurable internal-identity headers
  if conf.internal_identity_headers then
    for _, header in ipairs(conf.internal_identity_headers) do
      kong.service.request.clear_header(header)
    end
  end
end

function trust:access(conf)
  local uri = kong.request.get_path() or ""

  -- Blocked routes handled by request-termination plugin; skip trust logic
  if uri == "/api/2" or uri:sub(1, 7) == "/api/2/" or
     uri == "/admin" or uri:sub(1, 7) == "/admin/" or
     uri == "/metrics" or uri:sub(1, 9) == "/metrics/" or
     uri == "/internal" or uri:sub(1, 10) == "/internal/" or
     uri == "/apiary-native" or uri:sub(1, 15) == "/apiary-native/" then
    return
  end

  -- F-09: Strip external metadata on ALL routes (renderer included)
  strip_external_metadata(conf)

  -- Set correct X-Forwarded-Proto and X-Forwarded-For on all routes
  kong.service.request.set_header("X-Forwarded-Proto", kong.request.get_scheme() or "http")
  kong.service.request.set_header("X-Forwarded-For", kong.client.get_ip() or "127.0.0.1")

  if uri == "/api" or uri:sub(1, 5) == "/api/" then
    -- F-01: bearer comes from vault reference, already resolved by Kong
    local bearer = conf.bearer
    if not bearer or bearer == "" then
      return kong.response.exit(503, { code = "gateway_unconfigured" },
        { ["Cache-Control"] = "no-store" })
    end

    -- Preserve desktop capability header on /api routes only
    local desktop = kong.request.get_header("x-learnharness-desktop")
    kong.service.request.clear_header("X-LearnHarness-Desktop")

    -- Inject gateway-to-vertx bearer
    kong.service.request.set_header("Authorization", "Bearer " .. bearer)
    kong.service.request.set_header("X-Forwarded-Host", kong.request.get_header("Host") or kong.request.get_host() or "127.0.0.1")

    -- Restore desktop header if present
    if desktop then
      kong.service.request.set_header("X-LearnHarness-Desktop", desktop)
    end

    -- F-08: Sanitised request ID
    local request_id = sanitize_request_id(kong.request.get_header("X-Request-ID"))
    kong.ctx.shared.naruprof_request_id = request_id
    kong.ctx.shared.naruprof_start_time = ngx.now()
    kong.service.request.set_header("X-Request-ID", request_id)
  end
end

function trust:header_filter(conf)
  -- F-02: X-Accel-Buffering is set via route-level response_buffering now;
  -- add Cache-Control where upstream omitted it on SSE / NDJSON / streaming endpoints
  local uri = kong.request.get_path() or ""
  local ct = (kong.response.get_header("Content-Type") or ""):lower()
  local is_stream_ct = ct:find("text/event-stream", 1, true) or ct:find("application/x-ndjson", 1, true)
  if is_stream_ct or uri == "/api/events" or uri:match("^/api/chats/[^/]+/stream$") or
     uri:match("^/api/chats/[^/]+/side%-chats/[^/]+$") or
     uri:match("^/api/plugins/[^/]+/documents/markdown/?$") then
    if not kong.response.get_header("Cache-Control") then
      kong.response.set_header("Cache-Control", "no-cache, no-transform")
    end
    if not kong.response.get_header("X-Accel-Buffering") then
      kong.response.set_header("X-Accel-Buffering", "no")
    end
  end
end

function trust:log(conf)
  local request_id = kong.ctx.shared.naruprof_request_id
  if request_id and conf.log_timing then
    local status = kong.response.get_status()
    local upstream_time = ngx.var.upstream_response_time or "-"
    local start_time = kong.ctx.shared.naruprof_start_time
    local total_ms = "-"
    if start_time then
      total_ms = string.format("%.1f", (ngx.now() - start_time) * 1000)
    end
    -- F-08: Log at info level (not notice) so it is emitted with log_level=info
    kong.log.info("naruprof request_id=", request_id,
      " status=", tostring(status),
      " upstream_ms=", tostring(upstream_time),
      " total_ms=", total_ms)
  end
end

return trust
