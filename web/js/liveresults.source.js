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

    async request({ url, resource, signal, normalize, pollAfterMs = 60000, outgoingEtag = tag => tag,
      dependency = null, fullBodyEtag = null, cacheGroup = null, variant = null }) {
      const address = new URL(url);
      address.hash = "";
      address.searchParams.sort();
      const key = JSON.stringify([resource.provider, resource.competitionId, resource.language,
        resource.operation, address.href, variant]);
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
          const headerTag = tag ? outgoingEtag(tag) : fullBodyEtag;
          const response = await this.fetch(address.href, {
            method: "GET", cache: "no-store", credentials: "omit", signal: controller.signal,
            headers: headerTag ? { "If-None-Match": headerTag } : {}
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
          if (cacheGroup !== null) {
            for (const [otherKey, snapshot] of this.snapshots) {
              if (otherKey !== key && snapshot.cacheGroup === cacheGroup)
                this.snapshots.delete(otherKey);
            }
          }
          this.snapshots.set(key, { raw: structuredClone(raw), etag: meta.etag,
            pollAfterMs: meta.pollAfterMs, dependency, cacheGroup });
          return { changed: response.status !== 304 || cached.dependency !== dependency, data, meta };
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
    radioBaseUrl, normalizeTime4oClasses, normalizeTime4oResults, normalizeTime4oClub, normalizeTime4oRunners,
    normalizeEmmaPassings, normalizeTime4oRelay, splitBaseUrl, splitCompetitionId,
    transport = new JsonTransport() }) {
    if (!["liveres", "time4o", "emma"].includes(provider))
      throw new Error(`Unsupported results source: ${provider}`);
    const base = new URL(baseUrl, globalThis.document?.baseURI);
    const resource = { provider, competitionId: String(competitionId), language, operation: "getClasses" };
    if (!Number.isSafeInteger(pollAfterMs) || pollAfterMs < 0)
      throw new RetrievalError("Invalid configured polling interval", resource);
    const outgoingEtag = provider === "time4o" ?
      tag => /^"[^"]*"$/.test(tag) ? tag.slice(1, -1) : tag : undefined;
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

    function resultsRequest(operation, { id, includeTotal = false, noSplits = false, signal,
      classes, timeZone, intervalMs }) {
      if (!["string", "number"].includes(typeof id) || String(id).length === 0 ||
        (typeof id === "number" && !Number.isFinite(id)))
        throw new RetrievalError("A result identifier is required", { ...resource, operation });
      const requestResource = { ...resource, operation };
      if (intervalMs !== undefined && (!Number.isSafeInteger(intervalMs) || intervalMs < 0))
        throw new RetrievalError("Invalid configured polling interval", requestResource);
      const isClass = operation !== "getClubResults";
      const normalizationClasses = classes === undefined ? undefined : structuredClone(classes);
      let address;
      if (provider === "liveres") {
        address = new URL(url);
        address.searchParams.set("method", isClass ? "getclassresults" : "getclubresults");
        address.searchParams.set(isClass ? "class" : "club", id);
        address.searchParams.set("unformattedTimes", "true");
        if (isClass)
          address.searchParams.set("nosplits", String(noSplits));
        if (includeTotal)
          address.searchParams.set("includetotal", "true");
      } else {
        address = new URL(provider === "time4o" ? `race/${encodeURIComponent(resource.competitionId)}/entry` :
          `${encodeURIComponent(resource.competitionId)}/${isClass ? "classresults" : "clubresults"}`, base);
        address.searchParams.set(provider === "time4o" ? (isClass ? "raceClassId" : "organisationId") :
          (isClass ? "class" : "club"), id);
      }
      const normalize = payload => {
        let result;
        if (provider === "time4o") {
          if (!Array.isArray(payload.data) || !Array.isArray(normalizationClasses))
            throw new Error("Expected Time4o entries and class metadata");
          const convert = isClass ? normalizeTime4oResults : normalizeTime4oClub;
          if (typeof convert !== "function")
            throw new Error("Time4o result normalizer is not loaded");
          const classInfo = isClass ?
            normalizationClasses.find(item => String(item.id) === String(id)) : normalizationClasses;
          if (!classInfo)
            throw new Error("Time4o class metadata is unavailable");
          const entries = payload.data.map(entry =>
            entry && typeof entry.raceClassId === "number" ?
              { ...entry, raceClassId: String(entry.raceClassId) } : entry);
          result = convert({ ...payload, data: entries, type: "classresults" }, classInfo);
        } else {
          if ((provider === "liveres" && payload.status !== "OK") || !Array.isArray(payload.results))
            throw new Error("Expected a successful results array");
          result = { ...payload, status: "OK" };
          if (provider === "emma" && result.splitcontrols === undefined && result.splitControls !== undefined)
            result.splitcontrols = result.splitControls;
        }
        if (!Array.isArray(result?.results))
          throw new Error("Expected normalized results");
        if (isClass && result.results.length === 0 && result.splitcontrols === undefined)
          result.splitcontrols = [];
        if (isClass && !Array.isArray(result.splitcontrols))
          throw new Error("Expected class split controls");
        return result;
      };
      return transport.request({
        url: address.href, resource: requestResource, signal, normalize,
        pollAfterMs: intervalMs ?? pollAfterMs,
        dependency: provider === "time4o" ? JSON.stringify([normalizationClasses, timeZone]) : null, outgoingEtag
      });
    }

    function getClassChanges({ signal, intervalMs } = {}) {
      if (provider !== "liveres")
        throw new RetrievalError("Class change checks are only supported by LiveRes",
          { ...resource, operation: "getClassChanges" });
      if (intervalMs !== undefined && (!Number.isSafeInteger(intervalMs) || intervalMs < 0))
        throw new RetrievalError("Invalid configured polling interval", { ...resource, operation: "getClassChanges" });
      const address = new URL(url);
      address.searchParams.set("method", "getclasseslastchanged");
      return transport.request({
        url: address.href, resource: { ...resource, operation: "getClassChanges" }, signal,
        pollAfterMs: intervalMs ?? pollAfterMs,
        normalize(payload) {
          if (payload.status !== "OK" || !Array.isArray(payload.lastchanged))
            throw new Error("Expected class change metadata");
          return payload;
        }
      });
    }

    // LiveRes class results are revalidated through the lightweight class-change list while the
    // selected class has a positive change timestamp. Any other observed timestamp, including a
    // lower or missing one, fetches the class results again.
    const classChanges = new Map();
    function liveResClassResults(options) {
      const key = JSON.stringify([String(options.id), !!options.includeTotal, !!options.noSplits]);
      const fetchResults = observed => resultsRequest("getClassResults", options).then(result => {
        options.signal?.throwIfAborted();
        const lastChanged = observed ?? Number(result.data.lastchanged);
        classChanges.set(key, {
          data: structuredClone(result.data), etag: result.meta.etag,
          lastChanged: Number.isFinite(lastChanged) ? lastChanged : 0,
          validatedAt: result.meta.receivedAt
        });
        return result;
      });
      const state = classChanges.get(key);
      if (!(state?.lastChanged > 0) || Date.now() - state.validatedAt >= pollAfterMs)
        return fetchResults();
      return getClassChanges({ signal: options.signal, intervalMs: options.intervalMs }).then(changes => {
        options.signal?.throwIfAborted();
        const entry = changes.data.lastchanged.find(item => item && String(item.class) === String(options.id));
        const observed = entry ? Number(entry.lastchanged) : 0;
        if (observed !== state.lastChanged)
          return fetchResults(observed);
        if (changes.data.active !== undefined)
          state.data.active = changes.data.active;
        return {
          changed: false,
          data: structuredClone(state.data),
          meta: { ...changes.meta, etag: state.etag, validatedBy: "getClassChanges" }
        };
      });
    }

    function checkInterval(intervalMs, operation) {
      if (intervalMs !== undefined && (!Number.isSafeInteger(intervalMs) || intervalMs < 0))
        throw new RetrievalError("Invalid configured polling interval", { ...resource, operation });
      return intervalMs ?? pollAfterMs;
    }

    function specialRequest(operation, { signal, classId, className, courseId, includeTotal = false,
      classMask, classes, timeZone, intervalMs } = {}) {
      const requestResource = { ...resource, operation };
      const unsupported = message => {
        throw new RetrievalError(message, requestResource, "unsupported");
      };
      const required = (value, label) => {
        if (!["string", "number"].includes(typeof value) || String(value).length === 0 ||
          (typeof value === "number" && !Number.isFinite(value)))
          throw new RetrievalError(`${label} is required`, requestResource);
        return String(value);
      };
      if (operation === "getCourseSplits" && provider === "time4o") {
        if (!splitBaseUrl || !/^[1-9]\d*$/.test(String(splitCompetitionId)) ||
          !Number.isSafeInteger(Number(splitCompetitionId)))
          return unsupported("Course splits require an associated LiveRes competition");
        return createSource({ provider: "liveres", baseUrl: splitBaseUrl, competitionId: splitCompetitionId,
          language, pollAfterMs, transport }).getCourseSplits({ signal, className, courseId, intervalMs });
      }
      if (provider === "emma" || (provider === "time4o" &&
        ["getCourseResults", "getCourseSplits", "getSplitControls"].includes(operation)))
        return unsupported("Result operation is not supported");
      const metadata = classes === undefined ? undefined : structuredClone(classes);
      let address;
      let type;
      if (provider === "liveres") {
        address = new URL(url);
        const methods = { getRelayResults: "getrelayresults", getStartList: "getstartlist",
          getAllResults: "getplainresults", getCourseSplits: "getclasscoursesplits",
          getSplitControls: "getsplitcontrols" };
        address.searchParams.set("method", methods[operation]);
        if (operation === "getRelayResults" || operation === "getCourseSplits")
          address.searchParams.set("class", required(className, "Class name"));
        if (operation === "getRelayResults" || operation === "getAllResults")
          address.searchParams.set("unformattedTimes", "true");
        if (operation === "getAllResults") {
          if (classMask !== undefined)
            address.searchParams.set("classmask", required(classMask, "Class mask"));
          else if (includeTotal)
            address.searchParams.set("includetotal", "true");
        }
        if (operation === "getCourseSplits")
          address.searchParams.set("course", required(courseId, "Course identifier"));
      } else {
        address = new URL(`race/${encodeURIComponent(resource.competitionId)}/entry`, base);
        if (operation === "getRelayResults") {
          const id = required(classId, "Relay class identifier");
          required(className, "Relay class name");
          if (!id.endsWith(".1"))
            throw new RetrievalError("Expected first-leg relay class identifier", requestResource);
          address.searchParams.set("raceClassId", id.slice(0, -2) + ".all");
        } else {
          type = operation === "getStartList" ? "startlist" :
            classMask !== undefined ? "plainresultsclass_" + required(classMask, "Class mask") :
              includeTotal ? "plainresultstotal" : "plainresults";
        }
      }
      const variant = provider === "time4o" ? JSON.stringify([type, className]) : null;
      return transport.request({
        url: address.href, resource: requestResource, signal, outgoingEtag, variant,
        pollAfterMs: checkInterval(intervalMs, operation),
        dependency: provider === "time4o" ? JSON.stringify([metadata, timeZone]) : null,
        normalize(payload) {
          let result = payload;
          if (provider === "time4o") {
            if (!Array.isArray(payload.data) || !Array.isArray(metadata))
              throw new Error("Expected Time4o entries and class metadata");
            const entries = payload.data.map(entry =>
              entry && typeof entry.raceClassId === "number" ?
                { ...entry, raceClassId: String(entry.raceClassId) } : entry);
            if (operation === "getRelayResults") {
              if (typeof normalizeTime4oRelay !== "function")
                throw new Error("Time4o relay normalizer is not loaded");
              if (!metadata.some(item => item.className === className && item.isRelay))
                throw new Error("Time4o relay class metadata is unavailable");
              result = normalizeTime4oRelay({ ...payload, data: entries }, className, metadata);
            } else {
              if (typeof normalizeTime4oResults !== "function")
                throw new Error("Time4o result normalizer is not loaded");
              result = normalizeTime4oResults({ ...payload, data: entries, type }, metadata);
            }
          } else if (payload.status !== "OK")
            throw new Error("Expected a successful result response");
          if (operation === "getRelayResults") {
            if (!Number.isInteger(result.legs) || result.legs < 0 || !Array.isArray(result.relayresults) ||
              result.relayresults.length !== result.legs ||
              result.relayresults.some(leg => !leg || !Array.isArray(leg.results)))
              throw new Error("Expected relay legs and results");
          } else if (operation === "getSplitControls") {
            if (!Array.isArray(result.splitcontrols))
              throw new Error("Expected split controls");
          } else {
            if (!Array.isArray(result.results))
              throw new Error("Expected results");
            if (typeof result.className !== "string")
              throw new Error("Expected result class name");
            if (operation === "getCourseSplits" && !Array.isArray(result.splitcontrols))
              throw new Error("Expected course split controls");
            if (["getStartList", "getAllResults"].includes(operation) &&
              result.results.some(group => !group || typeof group.className !== "string" ||
                !Array.isArray(group.results)))
              throw new Error("Expected grouped results");
          }
          return result;
        }
      });
    }

    function runnersRequest(operation, { signal, classes, timeZone, intervalMs, dependencyExtra = null } = {}) {
      const requestResource = { ...resource, operation };
      if (provider === "emma")
        throw new RetrievalError("Runner lookup is not supported", requestResource, "unsupported");
      const metadata = classes === undefined ? undefined : structuredClone(classes);
      const address = provider === "liveres" ? new URL(url) :
        new URL(`race/${encodeURIComponent(resource.competitionId)}/entry`, base);
      if (provider === "liveres")
        address.searchParams.set("method", "getrunners");
      return transport.request({
        url: address.href, resource: requestResource, signal, outgoingEtag,
        pollAfterMs: checkInterval(intervalMs, operation),
        dependency: provider === "time4o" ? JSON.stringify([metadata, timeZone, dependencyExtra]) : null,
        normalize(payload) {
          if (provider === "liveres") {
            if (payload.status !== "OK" || !Array.isArray(payload.runners))
              throw new Error("Expected a successful runners array");
            return payload;
          }
          if (!Array.isArray(payload.data) || !Array.isArray(metadata))
            throw new Error("Expected Time4o entries and class metadata");
          if (typeof normalizeTime4oRunners !== "function")
            throw new Error("Time4o runner normalizer is not loaded");
          const entries = payload.data.map(entry =>
            entry && typeof entry.raceClassId === "number" ?
              { ...entry, raceClassId: String(entry.raceClassId) } : entry);
          const result = normalizeTime4oRunners({ ...payload, data: entries }, metadata);
          if (!Array.isArray(result?.runners))
            throw new Error("Expected normalized runners");
          return result;
        }
      });
    }

    function addCursor(address, cursor, operation) {
      address.searchParams.set("cursor_v2", "1");
      if (cursor === null)
        return;
      if (!cursor || typeof cursor.timestamp !== "string" || !cursor.timestamp ||
        !Number.isSafeInteger(cursor.dbid) || !Number.isSafeInteger(cursor.control))
        throw new RetrievalError("Invalid passing cursor", { ...resource, operation });
      address.searchParams.set("since", cursor.timestamp);
      address.searchParams.set("since_dbid", String(cursor.dbid));
      address.searchParams.set("since_control", String(cursor.control));
    }

    function passingCursor(payload, operation) {
      if (payload.since === "" && Number(payload.since_dbid) === 0 && Number(payload.since_control) === 0)
        return null;
      const cursor = { timestamp: payload.since, dbid: Number(payload.since_dbid),
        control: Number(payload.since_control) };
      if (typeof cursor.timestamp !== "string" || !cursor.timestamp ||
        !Number.isSafeInteger(cursor.dbid) || !Number.isSafeInteger(cursor.control))
        throw new Error(`Invalid ${operation} response cursor`);
      return cursor;
    }

    function passingRequest(operation, { signal, cursor = null, code, minBib, maxBib,
      classes, timeZone, intervalMs } = {}) {
      const requestResource = { ...resource, operation };
      const radio = operation === "getRadioPassings";
      if ((provider === "time4o" && (!radio || Number(code) !== -2)) || (provider === "emma" && radio))
        throw new RetrievalError("Passing stream is not supported", requestResource, "unsupported");
      for (const bound of [minBib, maxBib]) {
        if (bound != null && (!/^-?(?:0|[1-9]\d*)$/.test(String(bound)) || !Number.isSafeInteger(Number(bound))))
          throw new RetrievalError("Invalid bib range", requestResource);
      }
      if (minBib != null && maxBib != null && Number(minBib) > Number(maxBib))
        throw new RetrievalError("Invalid bib range", requestResource);
      if (provider === "time4o") {
        return runnersRequest(operation, { signal, classes, timeZone, intervalMs,
          dependencyExtra: [minBib ?? null, maxBib ?? null] }).then(result => ({
          ...result, delivery: "snapshot", cursor: null,
          data: { ...result.data, passings: result.data.runners.filter(runner =>
            runner && (runner.status === 9 || runner.status === 10) &&
            (minBib == null || runner.bib >= Number(minBib)) &&
            (maxBib == null || runner.bib <= Number(maxBib))) }
        }));
      }
      let address;
      if (provider === "emma")
        address = new URL(`${encodeURIComponent(resource.competitionId)}/passings`, base);
      else if (radio) {
        if (typeof radioBaseUrl !== "string" || !radioBaseUrl)
          throw new RetrievalError("Radio API URL is required", requestResource);
        if (!/^-?\d+$/.test(String(code)))
          throw new RetrievalError("Invalid radio control", requestResource);
        address = new URL(radioBaseUrl, globalThis.document?.baseURI);
        address.searchParams.set("comp", resource.competitionId);
        address.searchParams.set("lang", language);
        address.searchParams.set("method", "getradiopassings");
        address.searchParams.set("code", String(code));
        if (minBib != null)
          address.searchParams.set("minbib", String(minBib));
        if (maxBib != null)
          address.searchParams.set("maxbib", String(maxBib));
      } else {
        address = new URL(url);
        address.searchParams.set("method", "getlastpassings");
      }
      const delta = provider === "liveres" && (!radio || Number(code) !== -2);
      const cacheGroup = delta ? JSON.stringify([resource, operation, address.href]) : null;
      if (delta)
        addCursor(address, cursor, operation);
      else if (cursor !== null)
        throw new RetrievalError("Snapshot streams do not accept cursors", requestResource);
      return transport.request({
        url: address.href, resource: requestResource, signal,
        pollAfterMs: checkInterval(intervalMs, operation),
        fullBodyEtag: delta ? '""' : null,
        cacheGroup,
        normalize(payload) {
          if ((provider === "liveres" && payload.status !== "OK") || !Array.isArray(payload.passings))
            throw new Error("Expected a successful passings array");
          if (provider === "emma") {
            if (typeof normalizeEmmaPassings !== "function")
              throw new Error("Emma passing normalizer is not loaded");
            const result = normalizeEmmaPassings(payload);
            if (!Array.isArray(result?.passings))
              throw new Error("Expected normalized passings");
            return result;
          }
          if (delta)
            passingCursor(payload, operation);
          return payload;
        }
      }).then(result => ({
        ...result, delivery: delta && cursor !== null ? "delta" : "snapshot",
        cursor: delta ? passingCursor(result.data, operation) : null
      }));
    }

    return {
      getClasses({ signal } = {}) {
        return transport.request({
          url: url.href, resource, signal, normalize, pollAfterMs, outgoingEtag
        });
      },
      getClassResults({ classId, ...options } = {}) {
        if (provider === "liveres")
          return liveResClassResults({ ...options, id: classId });
        return resultsRequest("getClassResults", { ...options, id: classId });
      },
      getClubResults({ clubId, ...options } = {}) {
        return resultsRequest("getClubResults", { ...options, id: clubId });
      },
      getRelayResults(options = {}) {
        return specialRequest("getRelayResults", options);
      },
      getStartList(options = {}) {
        return specialRequest("getStartList", options);
      },
      getAllResults(options = {}) {
        return specialRequest("getAllResults", options);
      },
      getCourseResults({ courseId, ...options } = {}) {
        if (provider !== "liveres")
          throw new RetrievalError("Course results are not supported", { ...resource, operation: "getCourseResults" }, "unsupported");
        if (!["string", "number"].includes(typeof courseId) || !/^-?\d+$/.test(String(courseId)) ||
          !Number.isSafeInteger(Number(courseId)))
          throw new RetrievalError("Course identifier is required", { ...resource, operation: "getCourseResults" });
        return resultsRequest("getCourseResults", { ...options, includeTotal: false, id: "course::" + courseId });
      },
      getCourseSplits(options = {}) {
        return specialRequest("getCourseSplits", options);
      },
      getSplitControls(options = {}) {
        return specialRequest("getSplitControls", options);
      },
      getRunners(options = {}) {
        return runnersRequest("getRunners", options);
      },
      getLastPassings(options = {}) {
        return passingRequest("getLastPassings", options);
      },
      getRadioPassings(options = {}) {
        return passingRequest("getRadioPassings", options);
      },
      getClassChanges
    };
  }

  Namespace.RetrievalError = RetrievalError;
  Namespace.JsonTransport = JsonTransport;
  Namespace.createSource = createSource;
})(window.LiveResults || window.Messages || (window.LiveResults = {}));
