const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { responses } = require("./fixtures/results-retrieval-baseline.json");

function setup(sequence, provider = "liveres", messages = false,
  { local = false, competitionId = "fixture-event", resources = { _NOCLASSESYET: "No classes" }, single = false, hash = "" } = {}) {
  const elements = new Map();
  const events = { ready: [], hashchange: [] };
  const timers = new Map();
  const calls = [];
  const errors = [];
  const ajaxCalls = [];
  let timerId = 0;
  const document = { baseURI: "https://fixture.example/" };
  function $(selector) {
    if (!elements.has(selector))
      elements.set(selector, { value: "", writes: 0 });
    const element = elements.get(selector);
    const chain = {
      ready(fn) { events.ready.push(fn); return chain; },
      on(name, fn) { events[name]?.push(fn); return chain; },
      html(value) { element.value = value; element.writes++; return chain; },
      text(value) { element.value = value; element.writes++; return chain; },
      removeClass() { return chain; }, addClass() { return chain; }, show() { return chain; }, hide() { return chain; },
      hasClass() { return false; },
      attr(name, value) { element.attrs = { ...element.attrs, [name]: value }; return chain; },
      removeAttr() { return chain; },
      find() { return chain; }, scrollLeft() { return 0; }, scrollTop() { return 0; }
    };
    return chain;
  }
  $.ajax = options => { ajaxCalls.push(options); };
  $.each = (items, fn) => items.forEach((item, index) => fn(index, item));
  $.extend = (deep, target, source) => structuredClone(source);
  const context = vm.createContext({
    document, location: { hash }, navigator: { userAgent: "Test", platform: "Test" }, $, URL, Response,
    DataTable: { isDataTable: () => false },
    AbortController, structuredClone, console: { error: (...args) => errors.push(args) },
    setTimeout(fn, delay) { const id = ++timerId; timers.set(id, { fn, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    fetch: async (url, options) => {
      calls.push({ url, ...options });
      assert.ok(sequence.length, "Unexpected request");
      const next = sequence.shift();
      if (next instanceof Error)
        throw next;
      return next;
    }
  });
  context.window = context;
  for (const file of [messages ? "messages.js" : "liveresults.js", "liveresults.common.js",
    "liveresults.time4o.js", "liveresults.source.js", ...(messages ? [] : ["liveresults.radio.js"])])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context, { filename: file });
  const viewer = messages ? new context.Messages.AjaxViewer(false, 1, "fixture-event") :
    new context.LiveResults.AjaxViewer(local, competitionId, "en", "classes", "", "", "",
      "", resources, false, single, "auto", "", [], false, "",
      provider === "emma", provider === "time4o");
  viewer.isCompToday = () => true;
  return { viewer, elements, timers, calls, errors, ajaxCalls, events, context };
}

for (const provider of ["liveres", "time4o", "emma"]) {
  test(`${provider} viewer consumes normalized classes, coalesces loads and owns one polling timer`, async () => {
    const empty = { ...responses[`${provider}Classes`].body, [provider === "time4o" ? "data" : "classes"]: [] };
    const { viewer, elements, timers, calls } = setup([
      Response.json(responses[`${provider}Classes`].body, { headers: { ETag: '"classes"' } }),
      new Response(null, { status: 304, headers: { "X-LiveResults-Poll-After": "0" } }),
      Response.json(empty, { headers: { "X-LiveResults-Poll-After": "0" } })
    ], provider);
    const first = viewer.updateClassList();
    assert.equal(viewer.updateClassList(true), first);
    await first;
    assert.equal(calls.length, 1);
    assert.match(elements.get("#classes").value, /chooseClass\('Fixture Open'\)/);
    const writes = elements.get("#classes").writes;
    assert.equal(timers.size, 1);
    assert.equal([...timers.values()][0].delay, 60000);
    if (provider === "time4o")
      assert.equal(viewer.activeClasses[0].id, "fixture-class");
    await viewer.updateClassList();
    assert.equal(elements.get("#classes").writes, writes, "304 must not rebuild the class menu");
    assert.equal(viewer.classUpdateInterval, 0);
    assert.equal(timers.size, 0, "Zero disables polling, including after a 304");
    await viewer.updateClassList();
    assert.doesNotMatch(elements.get("#classes").value, /Fixture Open/, "An empty 200 must clear obsolete classes");
    assert.match(elements.get("#resultsHeader").value, /No classes/);
  });
}

test("class failures preserve the rendered menu, honor Retry-After, back off and reset on success", async () => {
  const { viewer, elements, timers, errors } = setup([
    Response.json(responses.liveresClasses.body, { headers: { ETag: '"classes"', "X-LiveResults-Poll-After": "10" } }),
    new Response("Unavailable", { status: 503, headers: { "Retry-After": "90" } }),
    new Error("Fixture network failure"),
    ...Array.from({ length: 3 }, () => new Error("Fixture network failure")),
    new Response(null, { status: 304, headers: { "X-LiveResults-Poll-After": "10" } })
  ]);
  await viewer.updateClassList();
  const menu = elements.get("#classes").value;
  await viewer.updateClassList();
  assert.equal(viewer.classListError.httpStatus, 503);
  assert.equal([...timers.values()][0].delay, 90000);
  assert.equal(elements.get("#classes").value, menu);
  for (const delay of [20000, 40000, 60000, 60000]) {
    await viewer.updateClassList();
    assert.equal([...timers.values()][0].delay, delay);
  }
  assert.equal(errors.length, 5, "Failures must be reported, not silently rescheduled");
  await viewer.updateClassList();
  assert.equal(viewer.classListError, null);
  assert.equal(viewer.classListFailures, 0);
  assert.equal([...timers.values()][0].delay, 10000);
});

test("long Retry-After delays cannot overflow into rapid browser polling", async () => {
  const { viewer, timers, calls } = setup([
    new Response("Unavailable", { status: 503, headers: { "Retry-After": "2147484" } })
  ]);
  await viewer.updateClassList();
  const [id, timer] = [...timers][0];
  assert.equal(timer.delay, 2147483647);
  timers.delete(id);
  timer.fn();
  assert.equal([...timers.values()][0].delay, 353);
  assert.equal(calls.length, 1);
});

test("pause aborts classes and an immediate resume rejects late old data", async () => {
  let release;
  const late = new Promise(resolve => { release = resolve; });
  const { viewer, elements, timers, errors } = setup([
    late, Response.json(responses.liveresClasses.body, { headers: { "X-LiveResults-Poll-After": "0" } })
  ]);
  viewer.updateLastPassings = () => {};
  viewer.checkForClassUpdate = () => {};
  const old = viewer.updateClassList();
  await Promise.resolve();
  viewer.setAutomaticUpdate(false);
  viewer.setAutomaticUpdate(true);
  const current = viewer.classListRequest;
  release(Response.json({ status: "OK", classes: [{ className: "Obsolete" }] }));
  await Promise.all([old, current]);
  assert.match(elements.get("#classes").value, /Fixture Open/);
  assert.doesNotMatch(elements.get("#classes").value, /Obsolete/);
  assert.equal(errors.length, 0);
  assert.equal(timers.size, 0);
});

test("historical competitions and paused viewers do not restart class polling", async () => {
  const { viewer, timers, calls } = setup([Response.json(responses.liveresClasses.body)]);
  viewer.isCompToday = () => false;
  await viewer.updateClassList();
  assert.equal(timers.size, 0);
  viewer.updateAutomatically = false;
  await viewer.updateClassList();
  assert.equal(calls.length, 1);
});

test("a failed render is retried using the cached snapshot even when validation returns 304", async () => {
  const { viewer, elements } = setup([
    Response.json(responses.liveresClasses.body, { headers: { ETag: '"classes"' } }),
    new Response(null, { status: 304, headers: { "X-LiveResults-Poll-After": "0" } })
  ]);
  const render = viewer.handleUpdateClassListResponse;
  viewer.handleUpdateClassListResponse = () => { throw new Error("Fixture rendering failure"); };
  await viewer.updateClassList(true);
  assert.ok(viewer.classListError);
  viewer.handleUpdateClassListResponse = render;
  await viewer.updateClassList();
  assert.match(elements.get("#classes").value, /Fixture Open/);
  assert.equal(viewer.classListError, null);
});

test("message-page classes use the same Time4o adapter before the existing runner flow", async () => {
  const { viewer, calls } = setup([
    Response.json(responses.time4oClasses.body, { headers: { ETag: '"classes"' } }),
    new Response(null, { status: 304 })
  ], "time4o", true);
  let runnerCalls = 0;
  viewer.updateRunnerList = () => { runnerCalls++; };
  await viewer.updateClassList();
  await viewer.updateClassList();
  assert.equal(viewer.activeClasses[0].className, "Fixture Open");
  assert.equal(calls[1].headers["If-None-Match"], "classes");
  assert.equal(runnerCalls, 2);
});

test("message-page runners use conditional requests and re-normalize changed classes", async () => {
  const renamed = structuredClone(responses.time4oClasses.body);
  renamed.data[0].name = "Renamed";
  const { viewer, calls, timers, errors } = setup([
    Response.json(responses.time4oClasses.body, { headers: { ETag: '"classes"' } }),
    Response.json(responses.time4oEntries.body, { headers: { ETag: '"entries"' } }),
    Response.json(renamed, { headers: { ETag: '"classes2"' } }),
    new Response(null, { status: 304, headers: { "X-LiveResults-Poll-After": "0" } })
  ], "time4o", true);
  await viewer.updateClassList();
  assert.equal(viewer.runnerList.values().next().value.class, "Fixture Open");
  await viewer.updateClassList();
  assert.equal(viewer.runnerList.values().next().value.class, "Renamed");
  assert.equal(calls[3].headers["If-None-Match"], "entries");
  assert.equal(errors.length, 0);
  assert.equal([...timers.values()].filter(timer => timer.delay === 30000).length, 0);
});

test("message-page runner failures retain data and respect Retry-After", async () => {
  const { viewer, timers, errors } = setup([
    Response.json(responses.time4oClasses.body),
    Response.json(responses.time4oEntries.body, { headers: { ETag: '"entries"' } }),
    Response.json(responses.time4oClasses.body),
    new Response("Unavailable", { status: 503, headers: { "Retry-After": "90" } })
  ], "time4o", true);
  await viewer.updateClassList();
  const previous = viewer.runnerList;
  await viewer.updateClassList();
  assert.equal(viewer.runnerList, previous);
  assert.equal(viewer.runnerListError.httpStatus, 503);
  assert.equal([...timers.values()].find(timer => timer.delay === 90000).delay, 90000);
  assert.equal(errors.length, 1);
});

test("last-passing deltas are queued once and a failed animation retains the accepted event", async () => {
  const { viewer, errors } = setup([]);
  const cursor = { timestamp: "2026-01-01 10:00:00", dbid: 1, control: 31 };
  viewer.lastPassingsInitialized = true;
  viewer._processPassingsQueue = () => { throw new Error("Cannot render"); };
  const batch = { changed: true, delivery: "delta", cursor, data: { passings: [{ runnerName: "A" }] } };
  assert.throws(() => viewer.handleUpdateLastPassings(batch), /Cannot render/);
  assert.equal(viewer.lastPassingsCursor, cursor);
  assert.equal(viewer.passingsQueue.length, 1);
  viewer._processPassingsQueue = () => {};
  viewer.handleUpdateLastPassings({ ...batch, changed: false }, true);
  assert.equal(viewer.passingsQueue.length, 1);
  viewer.isAnimatingPassings = true;
  viewer.handleUpdateLastPassings({ ...batch, data: { passings: Array.from({ length: 30 }, () => ({})) } });
  assert.equal(viewer.passingsQueue.length, 31, "Accepted backlog must not be truncated");
  assert.equal(errors.length, 0);
});

test("closing the passing stream aborts a late response without committing its cursor", async () => {
  const { viewer } = setup([]);
  let release;
  viewer.resultsSource = { getLastPassings: () => new Promise(resolve => { release = resolve; }) };
  const request = viewer.updateLastPassings();
  await Promise.resolve();
  viewer.autoUpdateLastPassings = false;
  viewer.stopStream("passings");
  release({ changed: true, delivery: "delta", cursor: { timestamp: "2026-01-01 10:00:00", dbid: 1, control: 31 },
    data: { passings: [{ runnerName: "Late" }] }, meta: { pollAfterMs: 1000 } });
  await request;
  assert.equal(viewer.lastPassingsCursor, null);
  assert.equal(viewer.passingsQueue.length, 0);
});

test("radio retries preserve control, bib filters and registration mode", async () => {
  const { viewer, timers, errors } = setup([]);
  const calls = [];
  viewer.resultsSource = {
    getRadioPassings: async options => {
      calls.push(options);
      if (calls.length === 1)
        throw new Error("Network failure");
      return { changed: true, delivery: "snapshot", cursor: null,
        data: { passings: [] }, meta: { pollAfterMs: 1000, receivedAt: 1 } };
    },
    getRunners: async options => {
      calls.push(options);
      return { changed: true, data: { runners: [] }, meta: { pollAfterMs: 1000, receivedAt: 1 } };
    }
  };
  viewer.handleUpdateRadioPassings = () => {};
  let openStart;
  viewer.handleUpdateStartRegistration = (data, time, open) => { openStart = open; };
  await viewer.updateRadioPassings(42, 10, 20);
  assert.equal(errors.length, 1);
  const [id, timer] = [...timers][0];
  timers.delete(id);
  timer.fn();
  await viewer.streams.radio.request;
  assert.deepEqual(calls.map(call => [call.code, call.minBib, call.maxBib]), [[42, 10, 20], [42, 10, 20]]);
  await viewer.updateStartRegistration(true);
  await viewer.updateStartRegistration();
  assert.equal(openStart, true);
  assert.equal(viewer.radioSelection.openStart, true);
  assert.equal(timers.size, 1);
  await viewer.updateRadioPassings(42, 10, 20);
  await viewer.updateRadioPassings(undefined, null, null);
  assert.equal(viewer.radioSelection.minBib, null);
  assert.equal(viewer.radioSelection.maxBib, null);
});

test("pause and resume cancel stale runner responses and restart the selected stream", async () => {
  const { viewer, timers } = setup([]);
  let release;
  let count = 0;
  viewer.resultsSource = { getRunners: () => {
    count++;
    if (count === 1)
      return new Promise(resolve => { release = resolve; });
    return Promise.resolve({ changed: true, data: { runners: [{ name: "Current" }] },
      meta: { pollAfterMs: 1000 } });
  } };
  viewer.updateLastPassings = () => {};
  viewer.updateClassList = () => {};
  viewer.checkForClassUpdate = () => {};
  const old = viewer.updateRunnerList();
  await Promise.resolve();
  await Promise.resolve();
  viewer.setAutomaticUpdate(false);
  viewer.setAutomaticUpdate(true);
  const current = viewer.streams.runners.request;
  release({ changed: true, data: { runners: [{ name: "Stale" }] }, meta: { pollAfterMs: 1000 } });
  await Promise.all([old, current]);
  assert.equal(viewer.runnerList.runners[0].name, "Current");
  assert.equal(count, 2);
  assert.equal([...timers.values()][0].delay, viewer.classUpdateInterval);
});

test("historical registration and runner lists continue polling, unlike passing streams", async () => {
  const { viewer, timers } = setup([]);
  viewer.isCompToday = () => false;
  viewer.resultsSource = { getRunners: async () => ({
    changed: true, data: { runners: [] }, meta: { pollAfterMs: 1000, receivedAt: 1 }
  }) };
  viewer.handleUpdateStartRegistration = () => {};
  await viewer.updateRunnerList();
  await viewer.updateStartRegistration(true);
  assert.equal(timers.size, 2);
  viewer.stopStream("runners");
  viewer.stopStream("radio");
  await viewer.pollStream("passings", 1000, async () => ({
    meta: { pollAfterMs: 1000 }
  }), () => {});
  assert.equal(timers.size, 0);
});

test("radio snapshot and deltas preserve newest-first order and empty deltas", () => {
  const { viewer, context, elements } = setup([]);
  context.scrollTo = () => {};
  viewer.filterTable = () => {};
  viewer.animateTable = () => {};
  const rows = { add: () => ({ draw() {} }) };
  viewer.currentTable = { data: () => ({ toArray: () => [] }), clear() {}, rows };
  const passing = name => ({ name, passtime: "10:00:00", status: 0, rank: 0, DT_RowClass: "" });
  viewer.radioData = [];
  viewer.handleUpdateRadioPassings({ status: "OK", passings: [passing("Old")] }, 1, 31, "snapshot", null);
  viewer.handleUpdateRadioPassings({ status: "OK", passings: [passing("Middle"), passing("New")] },
    1, 31, "delta", null);
  viewer.handleUpdateRadioPassings({ status: "OK", passings: [] }, 1, 31, "delta", null);
  assert.deepEqual(Array.from(viewer.radioData, item => item.name), ["New", "Middle", "Old"]);
  viewer.handleUpdateRadioPassings({ status: "OK", passings: [] }, 1, -2, "snapshot", null);
  assert.equal(viewer.radioData.length, 0);
  assert.equal(elements.get("#numberOfRunners").value, 0);
});

test("initial and polling club URLs use the correct provider endpoint on localhost and remotely", async () => {
  for (const local of [false, true]) {
    for (const provider of ["liveres", "time4o", "emma"]) {
      const body = provider === "time4o" ? { data: [] } : { status: "OK", results: [] };
      const { viewer, calls } = setup([
        Response.json(body, { headers: { ETag: '"club"' } }),
        new Response(null, { status: 304, headers: { "X-LiveResults-Poll-After": "0" } })
      ], provider, false, { local, competitionId: "10002" });
      viewer.isMultiDayEvent = local;
      viewer.activeClasses = [];
      viewer.updateClubResults = () => {};
      await viewer.viewClubResults("Heming Orientering");
      await viewer.loadResultView();
      assert.equal(calls.length, 2);
      for (const request of calls) {
        const url = new URL(request.url, "http://localhost/");
        if (provider === "liveres") {
          assert.equal(url.host, local ? "fixture.example" : "api.liveres.live");
          assert.equal(url.pathname, local ? "/api/api.php" : "/api.php");
          assert.equal(url.searchParams.get("comp"), "10002");
          assert.equal(url.searchParams.get("method"), "getclubresults");
          assert.equal(url.searchParams.get("club"), "Heming Orientering");
          assert.equal(url.searchParams.get("unformattedTimes"), "true");
          assert.equal(url.searchParams.get("includetotal"), local ? "true" : null);
        } else if (provider === "time4o") {
          assert.equal(url.origin, "https://center.time4o.com");
          assert.equal(url.pathname, "/api/v1/race/10002/entry");
          assert.equal(url.searchParams.get("organisationId"), "Heming Orientering");
        } else {
          assert.equal(url.origin, "https://api.orienteering.services");
          assert.equal(url.pathname, "/competitions/10002/clubresults");
          assert.equal(url.searchParams.get("club"), "Heming Orientering");
        }
      }
      assert.equal(new URL(calls[0].url, "http://localhost/").searchParams.has("last_hash"), false);
      assert.equal(calls[1].headers["If-None-Match"], provider === "time4o" ? "club" : '"club"');
    }
  }
});

test("navigation aborts late results; cached revisits still render and pause permits initial loads", async () => {
  let release;
  const late = new Promise(resolve => { release = resolve; });
  const body = name => ({ status: "OK", className: name, results: [], splitcontrols: [] });
  const { viewer, calls, timers } = setup([
    late, Response.json(body("B"), { headers: { ETag: '"b"' } }),
    new Response(null, { status: 304, headers: { "X-LiveResults-Poll-After": "0" } }),
    Response.json(body("C"))
  ]);
  const rendered = [];
  viewer.updateClassResults = data => rendered.push(data.className);
  const old = viewer.chooseClass("A");
  const current = viewer.chooseClass("B");
  release(Response.json(body("A")));
  await Promise.all([old, current]);
  assert.deepEqual(rendered, ["B"]);
  assert.equal(calls[0].signal.aborted, true);
  await viewer.chooseClass("B");
  assert.deepEqual(rendered, ["B", "B"]);
  viewer.setAutomaticUpdate(false);
  await viewer.chooseClass("C");
  assert.deepEqual(rendered, ["B", "B", "C"]);
  assert.equal(timers.size, 0);
});

test("LiveRes class-change checks stay inside the source, update indicators and retry result failures", async () => {
  const body = { status: "OK", className: "A", results: [{ name: "one", status: 0 }], splitcontrols: [], lastchanged: 1, active: 1 };
  const changes = (lastchanged, active) => ({ status: "OK", active, lastchanged: [{ class: "A", lastchanged }] });
  const { viewer, calls, timers, elements } = setup([
    Response.json(body, { headers: { "X-LiveResults-Poll-After": "10" } }),
    Response.json(changes(1, 0), { headers: { "X-LiveResults-Poll-After": "20" } }),
    Response.json(changes(2, 0)),
    new Response("", { status: 503, headers: { "Retry-After": "90" } }),
    Response.json(changes(2, 0)),
    Response.json({ ...body, lastchanged: 2 }, { headers: { "X-LiveResults-Poll-After": "0" } })
  ]);
  const rendered = [];
  viewer.updateClassResults = data => rendered.push(data.results.length);
  viewer.handleUpdateClassResults = data => rendered.push(data.results.length);
  await viewer.chooseClass("A");
  await viewer.loadResultView();
  assert.equal(calls.length, 2);
  assert.deepEqual(rendered, [1]);
  assert.equal(viewer.updateInterval, 20000);
  assert.match(elements.get("#liveIndicator").value, /notLiveClient/);
  await viewer.loadResultView();
  assert.equal(viewer.resultError.httpStatus, 503);
  assert.equal([...timers.values()][0].delay, 90000);
  await viewer.loadResultView();
  assert.deepEqual(calls.map(call => new URL(call.url).searchParams.get("method")), [
    "getclassresults", "getclasseslastchanged", "getclasseslastchanged", "getclassresults",
    "getclasseslastchanged", "getclassresults"
  ]);
  assert.deepEqual(rendered, [1, 1]);
  assert.equal(viewer.resultFailures, 0);
  assert.equal(timers.size, 0);
});

test("managed class polling survives predicted-time updates for inactive classes", async () => {
  const { viewer, timers } = setup([
    Response.json({ status: "OK", className: "A", results: [], splitcontrols: [] },
      { headers: { "X-LiveResults-Poll-After": "10" } })
  ]);
  viewer.updateClassResults = () => {};
  await viewer.chooseClass("A");
  const timer = viewer.resUpdateTimeout;
  assert.ok(timers.has(timer));
  viewer.updatePredictedTimes();
  assert.ok(timers.has(timer));
  // Unmanaged legacy views keep the original inactive-class gate.
  viewer.stopResultView();
  viewer.resultView = null;
  viewer.resUpdateTimeout = 99;
  timers.set(99, { fn() {}, delay: 1 });
  viewer.updatePredictedTimes();
  assert.equal(timers.has(99), false);
});

test("result failures use localized page resources", async () => {
  const resources = { _RESULTSLOADFAILED: "Kunne ikke laste resultater",
    _RESULTSUPDATEFAILED: "Kunne ikke oppdatere resultater", _UPDATEERROR: "Feil" };
  const { viewer, elements } = setup([new Response("", { status: 500 })], "liveres", false, { resources });
  await viewer.chooseClass("A");
  assert.equal(elements.get("#").value, "Kunne ikke laste resultater");
  assert.equal(elements.get("#updateinterval").value, "Feil");
  assert.equal(elements.get("#updateinterval").attrs.title, "Kunne ikke oppdatere resultater");
  const fallback = setup([new Response("", { status: 500 })], "liveres", false, { resources: {} });
  await fallback.viewer.chooseClass("A");
  assert.equal(fallback.elements.get("#").value, "Failed to load results");
});

test("Time4o result Date headers correct the server clock on the first load of a view", async () => {
  const { viewer } = setup([], "time4o");
  const now = Date.now();
  const metas = [{ pollAfterMs: 10, serverDate: now - 10000, receivedAt: now },
    { pollAfterMs: 10, serverDate: now - 30000, receivedAt: now }];
  viewer.activeClasses = [{ id: "1", className: "A" }];
  viewer.resultsSource = { getClassResults: async () => ({ changed: true,
    data: { status: "OK", className: "A", results: [], splitcontrols: [] }, meta: metas.shift() }) };
  viewer.updateClassResults = () => {};
  viewer.handleUpdateClassResults = () => {};
  await viewer.chooseClass("A");
  assert.equal(viewer.serverTimeDiff, 9500);
  await viewer.loadResultView();
  assert.equal(viewer.serverTimeDiff, 9500);
});

test("single-view startup ignores an existing hash while later hash navigation still works", () => {
  for (const single of [true, false]) {
    const { viewer, events } = setup([], "liveres", false, { single, hash: "#Other" });
    const chosen = [];
    viewer.chooseClass = name => chosen.push(name);
    events.ready.forEach(fn => fn());
    assert.deepEqual(chosen, single ? [] : ["Other"]);
    viewer.curClassName = "Explicit";
    events.hashchange.forEach(fn => fn());
    assert.deepEqual(chosen, single ? ["Other"] : ["Other", "Other"]);
  }
});

test("Time4o waits for class metadata before requesting a selected class", async () => {
  let release;
  const classes = new Promise(resolve => { release = resolve; });
  const { viewer } = setup([], "time4o");
  const operations = [];
  viewer.resultsSource = {
    getClasses: () => classes,
    getClassResults: async options => {
      operations.push(options);
      return { changed: true, data: { status: "OK", className: "A", results: [], splitcontrols: [] },
        meta: { pollAfterMs: 0 } };
    }
  };
  viewer.updateClassResults = () => {};
  const pending = viewer.chooseClass("A");
  assert.equal(operations.length, 0);
  release({ data: { classes: [{ id: "42", className: "A" }] } });
  await pending;
  assert.equal(operations[0].classId, "42");
  assert.equal(operations[0].classes[0].className, "A");
});

test("class structural changes and empty results rebuild the table while preserving its state", async () => {
  const body = (results, splitcontrols) => ({ status: "OK", className: "A", results, splitcontrols });
  const { viewer } = setup([
    Response.json(body([{ bib: 1, status: 0 }], [])),
    Response.json(body([{ bib: 1, status: 0 }], [{ code: 31 }])),
    Response.json(body([], []))
  ]);
  let rebuilt = 0;
  let destroyed = 0;
  let restored = 0;
  function table() {
    const columns = () => ({ visible: () => ({ toArray: () => [true] }), count: () => 1 });
    return {
      columns, column: () => ({ visible: () => { restored++; } }),
      settings: () => [{ aoColumns: [{ sName: "name" }] }],
      table: () => ({ container: () => ({}) }),
      order(value) { return value ? { draw() {} } : [[0, "asc"]]; },
      destroy() { destroyed++; }
    };
  }
  viewer.updateClassResults = data => {
    rebuilt++;
    viewer.currentTable = data.results.length ? table() : null;
  };
  viewer.handleUpdateClassResults = () => assert.fail("Structural changes must rebuild");
  await viewer.chooseClass("A");
  await viewer.loadResultView();
  await viewer.loadResultView();
  assert.equal(rebuilt, 3);
  assert.equal(destroyed, 2);
  assert.equal(restored, 1);
});

test("class results remove the empty-state message when runners appear", async () => {
  const body = results => ({ status: "OK", className: "A", results, splitcontrols: [] });
  const { viewer, elements, context } = setup([
    Response.json(body([])), Response.json(body([{ status: 0 }]))
  ]);
  viewer.resultsDiv = "result";
  viewer.updateClassResults = data => {
    if (!data.results.length)
      context.$("#result").html("No runners");
    else
      assert.equal(elements.get("#result").value, "");
  };
  await viewer.chooseClass("A");
  await viewer.loadResultView();
});

test("structural changes restore column visibility and sorting by name rather than position", async () => {
  const body = splitcontrols => ({ status: "OK", className: "A", results: [{ status: 0 }], splitcontrols });
  const { viewer } = setup([Response.json(body([])), Response.json(body([{ code: 31 }]))]);
  let rebuilt;
  function makeTable(names) {
    const restored = {};
    return {
      restored,
      columns: () => ({ visible: () => ({ toArray: () => [true, false] }) }),
      column: index => ({ visible: value => { restored[names[index]] = value; } }),
      settings: () => [{ aoColumns: names.map(sName => ({ sName })) }],
      table: () => ({ container: () => ({}) }),
      order(value) { if (!value) return [[0, "desc"]]; this.restoredOrder = value; return this; },
      draw() {}, destroy() {}
    };
  }
  viewer.updateClassResults = data => {
    rebuilt = makeTable(data.splitcontrols.length ? ["split", "finish", "status"] : ["finish", "status"]);
    viewer.currentTable = rebuilt;
  };
  await viewer.chooseClass("A");
  await viewer.loadResultView();
  assert.equal(rebuilt.restored.finish, true);
  assert.equal(rebuilt.restored.status, false);
  assert.equal(rebuilt.restored.split, undefined);
  assert.equal(rebuilt.restoredOrder[0][0], 1);
  assert.equal(rebuilt.restoredOrder[0][1], "desc");
});

test("failed incremental rendering retries the cached 304 snapshot", async () => {
  const body = name => ({ status: "OK", className: "A", results: [{ name, status: 0 }], splitcontrols: [] });
  const { viewer } = setup([
    Response.json(body("one"), { headers: { ETag: '"one"' } }),
    Response.json(body("two"), { headers: { ETag: '"two"' } }),
    new Response(null, { status: 304, headers: { "X-LiveResults-Poll-After": "0" } })
  ]);
  viewer.updateClassResults = () => {};
  let calls = 0;
  viewer.handleUpdateClassResults = data => {
    calls++;
    if (calls === 1)
      throw new Error("render failed");
    assert.equal(data.results[0].name, "two");
  };
  await viewer.chooseClass("A");
  await viewer.loadResultView();
  assert.ok(viewer.resultError);
  await viewer.loadResultView();
  assert.equal(calls, 2);
  assert.equal(viewer.resultError, null);
});

test("deferred animation work cannot revive an obsolete selection", async () => {
  const { viewer, timers } = setup([]);
  viewer.animating = true;
  viewer.chooseClass("old");
  assert.equal(timers.size, 1);
  viewer.viewClubResults("new");
  assert.equal(timers.size, 1);
  assert.equal(viewer.curClubName, "new");
  assert.equal(viewer.curClassName, null);
});

test("Time4o re-renders cached entries after timezone metadata changes on a 304", async () => {
  const { viewer } = setup([
    Response.json(responses.time4oEntries.body, { headers: { ETag: '"entries"' } }),
    new Response(null, { status: 304, headers: { "X-LiveResults-Poll-After": "0" } })
  ], "time4o");
  viewer.activeClasses = viewer.Time4oClassesToLiveres(responses.time4oClasses.body).classes;
  const starts = [];
  viewer.updateClassResults = data => starts.push(data.results[0].start);
  viewer.handleUpdateClassResults = data => starts.push(data.results[0].start);
  await viewer.chooseClass("Fixture Open");
  viewer.timeZone = "UTC";
  await viewer.loadResultView();
  assert.equal(starts.length, 2);
  assert.equal(starts[0] - starts[1], 360000);
});

test("club split-column changes rebuild instead of updating an incompatible table", async () => {
  const body = numSplits => ({ status: "OK", clubName: "Club", numSplits, results: [] });
  const { viewer } = setup([Response.json(body(0)), Response.json(body(2))]);
  const rendered = [];
  viewer.updateClubResults = data => rendered.push(data.numSplits);
  viewer.handleUpdateClubResults = () => assert.fail("Changed split columns require rebuilding");
  await viewer.viewClubResults("Club");
  await viewer.loadResultView();
  assert.deepEqual(rendered, [0, 2]);
});

test("special-view replies cannot overwrite a subsequently selected class", async () => {
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  const { viewer, calls } = setup([
    delayed,
    Response.json({ status: "OK", className: "A", results: [], splitcontrols: [] })
  ]);
  const rendered = [];
  viewer.updateClassResults = data => rendered.push(data.className);
  viewer.updateRelayResults = () => rendered.push("relay");
  const old = viewer.viewRelayResults("Relay");
  await Promise.resolve();
  await Promise.resolve();
  await viewer.chooseClass("A");
  release(Response.json({ status: "OK", className: "Relay", legs: 0, relayresults: [] }));
  await old;
  assert.equal(calls[0].signal.aborted, true);
  assert.deepEqual(rendered, ["A"]);
});

test("grouped views and standalone start list use one-shot conditional sources", async () => {
  const grouped = { status: "OK", className: "plainresults", results: [] };
  const { viewer, calls, timers, ajaxCalls } = setup([
    Response.json(grouped, { headers: { ETag: '"all"' } }), new Response(null, { status: 304 }),
    Response.json(responses.liveresRunners.body, { headers: { ETag: '"runners"' } }),
    new Response(null, { status: 304 })
  ]);
  const rendered = [];
  viewer.updateClassResults = data => rendered.push(data.className);
  viewer.handleUpdateStartList = data => rendered.push(data.runners[0].name);
  await viewer.chooseClass("plainresults");
  await viewer.chooseClass("plainresults");
  await viewer.updateStartList();
  await viewer.updateStartList();
  assert.deepEqual(rendered, ["plainresults", "plainresults", "Fixture Runner", "Fixture Runner"]);
  assert.equal(calls[1].headers["If-None-Match"], '"all"');
  assert.equal(calls[3].headers["If-None-Match"], '"runners"');
  assert.equal(timers.size, 0);
  assert.equal(ajaxCalls.length, 0);
});

test("course results use the managed lifecycle without multi-day totals", async () => {
  const body = { status: "OK", className: "course::2", results: [], splitcontrols: [], lastchanged: 0 };
  const { viewer, calls, timers } = setup([
    Response.json(body, { headers: { ETag: '"course"' } }),
    new Response(null, { status: 304, headers: { "X-LiveResults-Poll-After": "0" } })
  ]);
  viewer.isMultiDayEvent = true;
  const rendered = [];
  viewer.updateClassResults = data => rendered.push(data.className);
  await viewer.chooseClass("course::2");
  await viewer.loadResultView();
  assert.deepEqual(rendered, ["course::2"]);
  assert.equal(new URL(calls[0].url).searchParams.get("class"), "course::2");
  assert.equal(new URL(calls[0].url).searchParams.has("includetotal"), false);
  assert.equal(calls[1].headers["If-None-Match"], '"course"');
  assert.equal(timers.size, 0);
});

test("unsupported course views report an error without polling", async () => {
  const { viewer, errors, timers, calls } = setup([], "emma");
  await viewer.chooseClass("course::2");
  assert.equal(viewer.resultError.kind, "unsupported");
  assert.equal(errors.length, 1);
  assert.equal(calls.length, 0);
  assert.equal(timers.size, 0);
});

test("relay waits for Time4o class metadata and split views retain their parameters", async () => {
  const { viewer } = setup([], "time4o");
  let release;
  viewer.classListRequest = new Promise(resolve => { release = resolve; });
  const seen = [];
  viewer.resultsSource = {
    getRelayResults: async options => {
      seen.push(options);
      return { data: { status: "OK", className: "Relay", legs: 0, relayresults: [] },
        meta: { receivedAt: 1, pollAfterMs: 1000 } };
    },
    getCourseSplits: async options => {
      seen.push(options);
      return { data: { status: "OK", className: "Open", results: [], splitcontrols: [] },
        meta: { receivedAt: 1, pollAfterMs: 1000 } };
    }
  };
  viewer.updateRelayResults = () => {};
  viewer.updateSplitTimeResults = () => {};
  const relay = viewer.viewRelayResults("Relay-1");
  await Promise.resolve();
  assert.equal(seen.length, 0);
  viewer.activeClasses = [{ className: "Relay-1", id: "relay.1", isRelay: true }];
  release();
  await relay;
  assert.equal(seen[0].classId, "relay.1");
  viewer.showEcardTimes = true;
  await viewer.viewSplitTimeResults("Open", -1);
  assert.equal(seen[1].className, "Open");
  assert.equal(seen[1].courseId, -1);
});

test("Time4o hybrid split reads do not wait for unrelated class metadata", async () => {
  const { viewer } = setup([], "time4o");
  viewer.classListRequest = new Promise(() => {});
  viewer.showEcardTimes = true;
  let requested = false;
  viewer.resultsSource = { getCourseSplits: async () => {
    requested = true;
    return { data: { status: "OK", className: "Open", results: [], splitcontrols: [] },
      meta: { receivedAt: 1, pollAfterMs: 1000 } };
  } };
  viewer.updateSplitTimeResults = () => {};
  await viewer.viewSplitTimeResults("Open", 2);
  assert.equal(requested, true);
});

test("pausing and resuming a one-shot view rejects stale data and restarts its request", async () => {
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  const body = name => ({ status: "OK", className: "Relay", legs: 0, relayresults: [], label: name });
  const { viewer, calls } = setup([delayed, Response.json(body("new"))]);
  const rendered = [];
  viewer.updateRelayResults = data => rendered.push(data.label);
  viewer.updateLastPassings = () => {};
  viewer.updateClassList = () => {};
  const old = viewer.viewRelayResults("Relay");
  await Promise.resolve();
  await Promise.resolve();
  viewer.setAutomaticUpdate(false);
  viewer.setAutomaticUpdate(true);
  release(Response.json(body("old")));
  await old;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls[0].signal.aborted, true);
  assert.deepEqual(rendered, ["new"]);
});

test("pause aborts an in-flight result and resume loads the selected view again", async () => {
  let releaseOld;
  const oldResponse = new Promise(resolve => { releaseOld = resolve; });
  const body = name => ({ status: "OK", className: "A", results: [{ name, status: 0 }], splitcontrols: [] });
  const { viewer, calls } = setup([
    oldResponse, Response.json(body("new"), { headers: { "X-LiveResults-Poll-After": "0" } })
  ]);
  const rendered = [];
  viewer.updateClassResults = data => rendered.push(data.results[0].name);
  viewer.updateClassList = () => Promise.resolve();
  viewer.updateLastPassings = () => {};
  const old = viewer.chooseClass("A");
  viewer.setAutomaticUpdate(false);
  viewer.setAutomaticUpdate(true);
  releaseOld(Response.json(body("old")));
  await old;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls[0].signal.aborted, true);
  assert.deepEqual(rendered, ["new"]);
});

test("pause and resume retain a navigation deferred by animation", async () => {
  const { viewer, timers } = setup([
    Response.json({ status: "OK", className: "A", results: [], splitcontrols: [] },
      { headers: { "X-LiveResults-Poll-After": "0" } })
  ]);
  const rendered = [];
  viewer.updateClassResults = data => rendered.push(data.className);
  viewer.updateClassList = () => Promise.resolve();
  viewer.updateLastPassings = () => {};
  viewer.animating = true;
  viewer.chooseClass("A");
  viewer.setAutomaticUpdate(false);
  viewer.setAutomaticUpdate(true);
  viewer.animating = false;
  const [id, timer] = [...timers][0];
  timers.delete(id);
  timer.fn();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(rendered, ["A"]);
});
