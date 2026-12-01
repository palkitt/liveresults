(function (Namespace) {
  "use strict";

  class RetrievalError extends Error {
    constructor(message, resource, kind = "protocol", options = {}) {
      super(`${resource.provider}/${resource.operation}: ${message}`, { cause: options.cause });
      this.name = "RetrievalError";
      this.kind = kind;
      this.httpStatus = options.httpStatus ?? null;
      this.retryAfterMs = options.retryAfterMs ?? null;
    }
  }

  function pollInterval(response, payload, fallback, resource) {
    const header = response.headers.get("X-LiveResults-Poll-After");
    const seconds = header ?? payload.rt;
    if (seconds === undefined)
      return fallback;
    if (!/^\d+$/.test(String(seconds)) || !Number.isSafeInteger(Number(seconds) * 1000))
      throw new RetrievalError("Invalid polling interval", resource);
    return Number(seconds) * 1000;
  }

  function retryAfter(response) {
    if (![429, 503].includes(response.status))
      return null;
    const value = response.headers.get("Retry-After");
    if (value === null)
      return null;
    if (/^\d+$/.test(value) && Number.isSafeInteger(Number(value) * 1000))
      return Number(value) * 1000;
    const date = Date.parse(value);
    return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
  }

  class JsonTransport {
    constructor({ fetch = (...args) => globalThis.fetch(...args), timeoutMs = 15000 } = {}) {
      if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0)
        throw new Error("A positive request timeout is required");
      this.fetch = fetch;
      this.timeoutMs = timeoutMs;
      this.snapshots = new Map();
    }

    async request({ url, resource, signal, normalize, pollAfterMs = 60000, outgoingEtag = tag => tag }) {
      const address = new URL(url);
      address.hash = "";
      address.searchParams.sort();
      const key = JSON.stringify([resource.provider, resource.competitionId, resource.language,
        resource.operation, address.href]);
      const cached = this.snapshots.get(key);
      const controller = new AbortController();
      const abort = () => controller.abort(signal.reason);
      if (signal?.aborted)
        abort();
      else
        signal?.addEventListener("abort", abort, { once: true });
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, this.timeoutMs);
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          controller.signal.throwIfAborted();
          const tag = attempt === 0 ? cached?.etag : null;
          const response = await this.fetch(address.href, {
            method: "GET", cache: "no-store", credentials: "omit", signal: controller.signal,
            headers: tag ? { "If-None-Match": outgoingEtag(tag) } : {}
          });
          controller.signal.throwIfAborted();
          if (response.status === 304 && !tag) {
            if (attempt === 0)
              continue;
            throw new RetrievalError("Received 304 without a matching snapshot after recovery", resource);
          }
          if (response.status !== 304 && !response.ok)
            throw new RetrievalError(`HTTP ${response.status}`, resource, "http", {
              httpStatus: response.status, retryAfterMs: retryAfter(response)
            });

          let raw;
          if (response.status === 304)
            raw = cached.raw;
          else {
            try {
              raw = await response.json();
            } catch (error) {
              if (!(error instanceof SyntaxError))
                throw error;
              throw new RetrievalError("Invalid JSON response", resource, "protocol", { cause: error });
            }
          }
          controller.signal.throwIfAborted();
          if (!raw || typeof raw !== "object" || Array.isArray(raw))
            throw new RetrievalError("Expected a JSON object", resource);
          if (typeof raw.status === "string" && /^(ERR|ERROR|NOT MODIFIED)$/i.test(raw.status))
            throw new RetrievalError(raw.message || `Unexpected API status ${raw.status}`, resource);
          let data;
          try {
            data = normalize(structuredClone(raw));
          } catch (error) {
            throw new RetrievalError(error.message, resource, "protocol", { cause: error });
          }
          const etag = response.headers.get("ETag") ?? (response.status === 304 ? tag : null);
          if (etag !== null && !/^(?:W\/)?"[\x21\x23-\x7E\x80-\xFF]*"$/.test(etag))
            throw new RetrievalError("Invalid ETag response header", resource);
          const meta = {
            httpStatus: response.status,
            etag,
            pollAfterMs: pollInterval(response, response.status === 304 ? {} : raw,
              response.status === 304 ? cached.pollAfterMs : pollAfterMs, resource),
            serverDate: Date.parse(response.headers.get("Date")),
            receivedAt: Date.now()
          };
          if (!Number.isFinite(meta.serverDate))
            meta.serverDate = null;
          controller.signal.throwIfAborted();
          this.snapshots.set(key, { raw: structuredClone(raw), etag: meta.etag, pollAfterMs: meta.pollAfterMs });
          return { changed: response.status !== 304, data, meta };
        }
      } catch (error) {
        if (timedOut)
          throw new RetrievalError("Request timed out", resource, "timeout", { cause: error });
        if (signal?.aborted)
          throw signal.reason;
        if (error instanceof RetrievalError)
          throw error;
        throw new RetrievalError(error.message, resource, "network", { cause: error });
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
      }
    }
  }

  function createSource({ provider, baseUrl, competitionId, language = "en", pollAfterMs = 60000,
    normalizeTime4oClasses, transport = new JsonTransport() }) {
    if (!["liveres", "time4o", "emma"].includes(provider))
      throw new Error(`Unsupported results source: ${provider}`);
    const base = new URL(baseUrl, globalThis.document?.baseURI);
    const resource = { provider, competitionId: String(competitionId), language, operation: "getClasses" };
    if (!Number.isSafeInteger(pollAfterMs) || pollAfterMs < 0)
      throw new RetrievalError("Invalid configured polling interval", resource);
    let url;
    if (provider === "liveres") {
      url = new URL(base);
      url.searchParams.set("comp", resource.competitionId);
      url.searchParams.set("lang", language);
      url.searchParams.set("method", "getclasses");
      url.searchParams.delete("last_hash");
    } else {
      if (!base.pathname.endsWith("/"))
        base.pathname += "/";
      const competition = encodeURIComponent(resource.competitionId);
      url = new URL(provider === "time4o" ? `race/${competition}/raceClass` : `${competition}/classes`, base);
    }

    function normalize(payload) {
      let result;
      if (provider === "time4o") {
        if (!Array.isArray(payload.data) || payload.data.some(entry =>
          !entry || !["string", "number"].includes(typeof entry.id) || typeof entry.name !== "string"))
          throw new Error("Expected Time4o class data with identifiers and names");
        if (typeof normalizeTime4oClasses !== "function")
          throw new Error("Time4o class normalizer is not loaded");
        result = normalizeTime4oClasses(payload);
      } else {
        if ((provider === "liveres" && payload.status !== "OK") || !Array.isArray(payload.classes))
          throw new Error("Expected a successful classes response");
        if (provider === "emma") {
          if (payload.classes.some(name => typeof name !== "string"))
            throw new Error("Expected Emma class names");
          result = { ...payload, status: "OK", classes: payload.classes.map(name => ({ id: name, className: name })) };
        } else
          result = { ...payload, classes: payload.classes.map(entry => ({ ...entry, id: entry.className })) };
      }
      if (!Array.isArray(result?.classes) || result.classes.some(entry =>
        !entry || entry.id === undefined || entry.id === null || typeof entry.className !== "string"))
        throw new Error("Expected normalized classes with identifiers and names");
      result.classes = result.classes.map(entry => ({ ...entry, id: String(entry.id) }));
      return result;
    }

    return {
      getClasses({ signal } = {}) {
        return transport.request({
          url: url.href, resource, signal, normalize, pollAfterMs,
          outgoingEtag: provider === "time4o" ? tag => /^"[^"]*"$/.test(tag) ? tag.slice(1, -1) : tag : undefined
        });
      }
    };
  }

  Namespace.RetrievalError = RetrievalError;
  Namespace.JsonTransport = JsonTransport;
  Namespace.createSource = createSource;
})(window.LiveResults || window.Messages || (window.LiveResults = {}));
