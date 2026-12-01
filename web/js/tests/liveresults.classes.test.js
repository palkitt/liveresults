const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { responses } = require("./fixtures/results-retrieval-baseline.json");

function setup(sequence, provider = "liveres", messages = false, { local = false, competitionId = "fixture-event" } = {}) {
  const elements = new Map();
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
      ready() {}, on() {},
      html(value) { element.value = value; element.writes++; return chain; },
      removeClass() { return chain; }, addClass() { return chain; }, show() { return chain; }
    };
    return chain;
  }
  $.ajax = options => { ajaxCalls.push(options); };
  const context = vm.createContext({
    document, navigator: { userAgent: "Test", platform: "Test" }, $, URL, Response,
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
    "liveresults.time4o.js", "liveresults.source.js"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context, { filename: file });
  const viewer = messages ? new context.Messages.AjaxViewer(false, 1, "fixture-event") :
    new context.LiveResults.AjaxViewer(local, competitionId, "en", "classes", "", "", "",
      "", { _NOCLASSESYET: "No classes" }, false, false, "auto", "", [], false, "",
      provider === "emma", provider === "time4o");
  viewer.isCompToday = () => true;
  return { viewer, elements, timers, calls, errors, ajaxCalls };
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

test("initial and polling club URLs use the correct provider endpoint on localhost and remotely", () => {
  for (const local of [false, true]) {
    for (const provider of ["liveres", "time4o", "emma"]) {
      const { viewer, ajaxCalls } = setup([], provider, false, { local, competitionId: "10002" });
      viewer.isMultiDayEvent = local;
      viewer.viewClubResults("Heming Orientering");
      viewer.currentTable = {};
      viewer.checkForClubUpdate();
      assert.equal(ajaxCalls.length, 2);
      for (const request of ajaxCalls) {
        const url = new URL(request.url, "http://localhost/");
        if (provider === "liveres") {
          assert.equal(url.host, local ? "localhost" : "api.liveres.live");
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
      assert.equal(new URL(ajaxCalls[0].url, "http://localhost/").searchParams.has("last_hash"), false);
    }
  }
});
