var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// dashboard-service.js
var dashboardReports = [
  "total",
  "hits",
  "toprefs",
  "browsers",
  "systems",
  "locations",
  "languages",
  "sizes",
  "campaigns"
];
function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
__name(wait, "wait");
function errorMessage(error) {
  return error instanceof Error ? error.message : "Unable to load this report.";
}
__name(errorMessage, "errorMessage");
function dashboardRange(now) {
  const end = new Date(now);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 29);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
    label: "Last 30 days"
  };
}
__name(dashboardRange, "dashboardRange");
function createDashboardService({
  apiBaseUrl,
  apiToken,
  cacheTtlMilliseconds = 6e5,
  requestIntervalMilliseconds = 350,
  requestTimeoutMilliseconds = 1e4,
  rowLimit = 10,
  initialDashboard,
  fetchImplementation = fetch,
  now = /* @__PURE__ */ __name(() => /* @__PURE__ */ new Date(), "now")
}) {
  let cachedDashboard = initialDashboard;
  let refreshPromise;
  let nextRequestStart = 0;
  async function fetchReport(name, range) {
    const requestStart = Math.max(Date.now(), nextRequestStart);
    nextRequestStart = requestStart + requestIntervalMilliseconds;
    await wait(requestStart - Date.now());
    const upstreamUrl = new URL(name, `${apiBaseUrl.replace(/\/$/, "")}/`);
    upstreamUrl.searchParams.set("start", range.start);
    upstreamUrl.searchParams.set("end", range.end);
    if (name !== "total") {
      upstreamUrl.searchParams.set("limit", String(rowLimit));
    }
    const response = await fetchImplementation(upstreamUrl, {
      signal: AbortSignal.timeout(requestTimeoutMilliseconds),
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json"
      }
    });
    if (!response.ok) {
      throw new Error(`GoatCounter returned ${response.status} for ${name}.`);
    }
    return response.json();
  }
  __name(fetchReport, "fetchReport");
  async function refreshDashboard() {
    const range = dashboardRange(now());
    const lastAttemptAt = now().toISOString();
    const results = await Promise.allSettled(
      dashboardReports.map(async (name) => [name, await fetchReport(name, range), now().toISOString()])
    );
    const data = { ...cachedDashboard?.data };
    const reportMetadata = { ...cachedDashboard?.reportMetadata };
    const errors = {};
    results.forEach((result, index) => {
      const name = dashboardReports[index];
      if (result.status === "fulfilled") {
        data[name] = result.value[1];
        reportMetadata[name] = { updatedAt: result.value[2], range };
      } else {
        data[name] ??= null;
        errors[name] = errorMessage(result.reason);
      }
    });
    if (Object.keys(errors).length === dashboardReports.length && !dashboardReports.some((name) => data[name] != null)) {
      throw new Error("Unable to load GoatCounter dashboard data.");
    }
    const dashboard = {
      generatedAt: now().toISOString(),
      range,
      lastAttemptAt,
      stale: Object.keys(errors).length > 0,
      data,
      reportMetadata,
      errors
    };
    cachedDashboard = dashboard;
    return dashboard;
  }
  __name(refreshDashboard, "refreshDashboard");
  return {
    async getDashboard() {
      const cacheIsFresh = cachedDashboard && now().getTime() - Date.parse(cachedDashboard.generatedAt) < cacheTtlMilliseconds;
      if (cacheIsFresh) {
        return cachedDashboard;
      }
      if (!refreshPromise) {
        refreshPromise = refreshDashboard().finally(() => {
          refreshPromise = void 0;
        });
      }
      return refreshPromise;
    }
  };
}
__name(createDashboardService, "createDashboardService");

// server.js
var pollIntervalMilliseconds = 15 * 60 * 1e3;
var maximumClients = 64;
function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
__name(jsonResponse, "jsonResponse");
var Dashboard = class {
  static {
    __name(this, "Dashboard");
  }
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.pendingRefresh = void 0;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      this.state = await ctx.storage.get("dashboardState") ?? { lastAttemptAt: null, payload: null };
    });
  }
  clients() {
    return this.ctx.getWebSockets().filter((socket) => socket.readyState === 1);
  }
  async fetch(request) {
    const pathname = new URL(request.url).pathname;
    if (pathname === "/api/dashboard") {
      return jsonResponse(
        this.state.payload ?? { error: "No dashboard snapshot is available yet." },
        this.state.payload && !this.state.payload.error ? 200 : 503
      );
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return jsonResponse({ error: "A WebSocket connection is required." }, 426);
    }
    if (!this.env.GOATCOUNTER_API_BASE_URL || !this.env.GOATCOUNTER_API_TOKEN) {
      return jsonResponse({ error: "Dashboard upstream credentials are not configured." }, 503);
    }
    if (this.clients().length >= maximumClients) {
      return jsonResponse({ error: "Dashboard connection limit reached." }, 503);
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify(this.state.payload ?? { status: "Loading dashboard..." }));
    this.ctx.waitUntil(this.refreshIfDue());
    return new Response(null, { status: 101, webSocket: client });
  }
  refreshIfDue() {
    this.pendingRefresh ??= this.refresh().finally(() => {
      this.pendingRefresh = void 0;
    });
    return this.pendingRefresh;
  }
  async refresh() {
    if (this.clients().length === 0) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const now = Date.now();
    const nextAttemptAt = this.state.lastAttemptAt == null ? now : this.state.lastAttemptAt + pollIntervalMilliseconds;
    if (now < nextAttemptAt) {
      await this.ctx.storage.setAlarm(nextAttemptAt);
      return;
    }
    this.state.lastAttemptAt = now;
    await this.ctx.storage.put("dashboardState", { ...this.state });
    await this.ctx.storage.setAlarm(now + pollIntervalMilliseconds);
    const service = createDashboardService({
      apiBaseUrl: this.env.GOATCOUNTER_API_BASE_URL,
      apiToken: this.env.GOATCOUNTER_API_TOKEN,
      cacheTtlMilliseconds: 0,
      initialDashboard: this.state.payload,
      requestIntervalMilliseconds: 350,
      requestTimeoutMilliseconds: 1e4,
      rowLimit: 10
    });
    try {
      this.state.payload = await service.getDashboard();
    } catch {
      this.state.payload = {
        error: "Unable to reach the GoatCounter API.",
        lastAttemptAt: new Date(now).toISOString()
      };
    }
    await this.ctx.storage.put("dashboardState", { ...this.state });
    const message = JSON.stringify(this.state.payload);
    for (const socket of this.clients()) {
      try {
        socket.send(message);
      } catch {
        socket.close(1011, "Unable to send dashboard update.");
      }
    }
    if (this.clients().length === 0) {
      await this.ctx.storage.deleteAlarm();
    }
  }
  async alarm() {
    await this.refreshIfDue();
  }
  async webSocketClose(socket, code) {
    socket.close([1005, 1006, 1015].includes(code) ? 1e3 : code);
    if (this.clients().length === 0) {
      await this.ctx.storage.deleteAlarm();
    }
  }
  async webSocketError(socket) {
    await this.webSocketClose(socket, 1011);
  }
  async webSocketMessage(socket) {
    await this.webSocketClose(socket, 1008);
  }
};
var server_default = {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const allowedOrigin = env.DASHBOARD_ORIGIN || "https://jonoblades.github.io";
    if (origin && origin !== allowedOrigin) {
      return jsonResponse({ error: "Dashboard origin is not allowed." }, 403);
    }
    const pathname = new URL(request.url).pathname;
    if (!["/api/dashboard", "/api/dashboard/events"].includes(pathname)) {
      return jsonResponse({ error: "Not found." }, 404);
    }
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": allowedOrigin,
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          Vary: "Origin"
        }
      });
    }
    if (request.method !== "GET") {
      return jsonResponse({ error: "Method not allowed." }, 405);
    }
    const response = await env.DASHBOARD.getByName("public-dashboard").fetch(request);
    if (response.status === 101) {
      return response;
    }
    const headers = new Headers(response.headers);
    headers.set("Access-Control-Allow-Origin", allowedOrigin);
    headers.set("Vary", "Origin");
    return new Response(response.body, { status: response.status, headers });
  }
};

// ../node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-qSmWF5/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = server_default;

// ../node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-qSmWF5/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  Dashboard,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=server.js.map
