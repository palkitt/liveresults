const test = require("node:test");
const assert = require("node:assert/strict");
const { responses } = require("./fixtures/results-retrieval-baseline.json");

global.window = { LiveResults: { AjaxViewer: class AjaxViewer {} } };
require("../liveresults.common.js");
require("../liveresults.time4o.js");
require("../liveresults.source.js");
const { JsonTransport, RetrievalError, createSource } = window.LiveResults;
const normalizer = new window.LiveResults.AjaxViewer();
const resource = { provider: "liveres", competitionId: "1", language: "en", operation: "getClasses" };

function json(body, headers = {}, status = 200) {
  return Response.json(body, { status, headers });
}

function unchanged(headers = {}) {
  const response = new Response(null, { status: 304, headers });
  response.json = () => { throw new Error("Never parse a 304 body"); };
  return response;
}

function transportWith(sequence) {
  const calls = [];
  const transport = new JsonTransport({
    fetch: async (url, options) => {
      calls.push({ url, ...options });
      assert.ok(sequence.length, "Unexpected extra request");
      const next = sequence.shift();
      if (next instanceof Error)
        throw next;
      return next;
    }
  });
  return { transport, calls };
}

function read(transport, options = {}) {
  return transport.request({
    url: "https://fixture.example/api.php?method=getclasses&comp=1",
    resource, normalize: data => data, ...options
  });
}

function source(provider, transport, options = {}) {
  return createSource({
    provider, transport, competitionId: "fixture-event", language: "en",
    baseUrl: provider === "liveres" ? "https://fixture.example/api.php" : "https://fixture.example/",
    normalizeTime4oClasses: normalizer.Time4oClassesToLiveres.bind(normalizer),
    normalizeTime4oResults: normalizer.Time4oResultsToLiveres.bind(normalizer),
    normalizeTime4oRelay: normalizer.Time4oRelayResultsToLiveres.bind(normalizer),
    normalizeTime4oClub: normalizer.Time4oClubResultsToLiveres.bind(normalizer),
    normalizeTime4oRunners: normalizer.Time4oEntryListToLiveres.bind(normalizer),
    radioBaseUrl: "https://fixture.example/radioapi.php",
    normalizeEmmaPassings: payload => ({ ...payload, status: "OK",
      passings: payload.passings.map(passing => ({ ...passing, runnerName: passing.name })) }),
    ...options
  });
}

test("passing adapters keep cursors independent from ETags and revalidate empty deltas", async () => {
  const initial = { status: "OK", passings: [{ runnerName: "Initial" }],
    since: "2026-01-01 10:00:00", since_dbid: 1, since_control: 31 };
  const next = { status: "OK", passings: [], since: initial.since, since_dbid: 1, since_control: 31 };
  const { transport, calls } = transportWith([
    json(initial, { ETag: 'W/"initial"' }), json(next, { ETag: 'W/"empty"' }), unchanged()
  ]);
  const adapter = source("liveres", transport);
  const first = await adapter.getLastPassings();
  assert.equal(first.delivery, "snapshot");
  assert.deepEqual(first.cursor, { timestamp: initial.since, dbid: 1, control: 31 });
  const second = await adapter.getLastPassings({ cursor: first.cursor });
  assert.equal(second.delivery, "delta");
  assert.deepEqual(second.cursor, first.cursor);
  const third = await adapter.getLastPassings({ cursor: first.cursor });
  assert.equal(third.changed, false);
  assert.equal(calls[0].headers["If-None-Match"], '""');
  assert.equal(calls[1].headers["If-None-Match"], '""');
  assert.equal(calls[2].headers["If-None-Match"], 'W/"empty"');
  assert.equal(new URL(calls[1].url).searchParams.get("since_control"), "31");
  assert.equal(new URL(calls[1].url).searchParams.get("cursor_v2"), "1");
});

test("radio and runners use provider operations and preserve filters and snapshots", async () => {
  const changes = { status: "OK", passings: [], since: "", since_dbid: 0, since_control: 0 };
  const { transport, calls } = transportWith([
    json(responses.liveresRunners.body), json(changes), json({ status: "OK", passings: [] })
  ]);
  const adapter = source("liveres", transport);
  assert.equal((await adapter.getRunners()).data.runners.length, 1);
  const radio = await adapter.getRadioPassings({ code: 31, minBib: 4, maxBib: 7 });
  assert.equal(radio.delivery, "snapshot");
  assert.equal(calls[1].headers["If-None-Match"], '""');
  const address = new URL(calls[1].url);
  assert.equal(address.pathname, "/radioapi.php");
  assert.equal(address.searchParams.get("code"), "31");
  assert.equal(address.searchParams.get("minbib"), "4");
  assert.equal(address.searchParams.get("maxbib"), "7");
  assert.equal((await adapter.getRadioPassings({ code: -2 })).delivery, "snapshot");
  assert.deepEqual(calls[2].headers, {});
  assert.throws(() => source("emma", transport).getRunners(), RetrievalError);
  assert.throws(() => source("time4o", transport).getLastPassings(), RetrievalError);
  assert.throws(() => source("time4o", transport).getRadioPassings({ code: 1000 }), RetrievalError);
});

test("Time4o runners and left-in-forest snapshots re-normalize when metadata changes", async () => {
  const payload = structuredClone(responses.time4oEntries.body);
  payload.data[0].status.status = "Active";
  const classes = normalizer.Time4oClassesToLiveres(responses.time4oClasses.body).classes;
  const { transport } = transportWith([
    json(payload, { ETag: '"runners"' }), unchanged(),
    json(payload, { ETag: '"radio"' }), unchanged()
  ]);
  const adapter = source("time4o", transport);
  assert.equal((await adapter.getRunners({ classes })).data.runners[0].class, "Fixture Open");
  const renamed = structuredClone(classes);
  renamed[0].className = "Renamed";
  const changed = await adapter.getRunners({ classes: renamed });
  assert.equal(changed.changed, true);
  assert.equal(changed.data.runners[0].class, "Renamed");
  assert.equal((await adapter.getRadioPassings({ code: -2, classes })).data.passings.length, 1);
  assert.equal((await adapter.getRadioPassings({ code: -2, classes: renamed })).changed, true);
});

test("Time4o radio applies bib filters even when entries are unchanged", async () => {
  const payload = structuredClone(responses.time4oEntries.body);
  payload.data[0].status.status = "Active";
  const classes = normalizer.Time4oClassesToLiveres(responses.time4oClasses.body).classes;
  const bib = normalizer.Time4oEntryListToLiveres(payload, classes).runners[0].bib;
  const { transport } = transportWith([json(payload, { ETag: '"entries"' }), unchanged()]);
  const adapter = source("time4o", transport);
  assert.equal((await adapter.getRadioPassings({ code: -2, classes, minBib: bib, maxBib: bib })).data.passings.length, 1);
  const filtered = await adapter.getRadioPassings({ code: -2, classes, minBib: bib + 1 });
  assert.equal(filtered.changed, true);
  assert.equal(filtered.data.passings.length, 0);
  assert.throws(() => adapter.getRadioPassings({ code: -2, classes, minBib: 10, maxBib: 2 }), RetrievalError);
});

test("LiveRes special result operations use independent conditional resources and preserve options", async () => {
  const grouped = { status: "OK", className: "plainresults", results: [{ className: "Open", results: [] }] };
  const relay = { status: "OK", className: "Relay", legs: 0, relayresults: [] };
  const splits = { status: "OK", className: "Open", results: [], splitcontrols: [] };
  const course = { status: "OK", className: "course::2", results: [], splitcontrols: [] };
  const control = { status: "OK", splitcontrols: [] };
  const { transport, calls } = transportWith([
    json(grouped, { ETag: '"all"' }), unchanged(),
    json(grouped), json(grouped), json(relay, { ETag: '"relay"' }), unchanged(),
    json(splits), json(course), json(control)
  ]);
  const adapter = source("liveres", transport);
  await adapter.getAllResults({ classMask: "A & B" });
  assert.equal((await adapter.getAllResults({ classMask: "A & B" })).changed, false);
  await adapter.getAllResults({ includeTotal: true });
  await adapter.getStartList();
  await adapter.getRelayResults({ className: "Relay" });
  assert.equal((await adapter.getRelayResults({ className: "Relay" })).changed, false);
  await adapter.getCourseSplits({ className: "Open", courseId: -1 });
  await adapter.getCourseResults({ courseId: 2, noSplits: true, includeTotal: true });
  await adapter.getSplitControls();
  assert.equal(calls[1].headers["If-None-Match"], '"all"');
  assert.equal(calls[5].headers["If-None-Match"], '"relay"');
  const addresses = calls.map(call => new URL(call.url));
  assert.equal(addresses[0].searchParams.get("classmask"), "A & B");
  assert.equal(addresses[2].searchParams.get("includetotal"), "true");
  assert.equal(addresses[3].searchParams.get("method"), "getstartlist");
  assert.equal(addresses[6].searchParams.get("course"), "-1");
  assert.equal(addresses[7].searchParams.get("class"), "course::2");
  assert.equal(addresses[7].searchParams.has("includetotal"), false);
  assert.equal(addresses[8].searchParams.get("method"), "getsplitcontrols");
});

test("Time4o special results re-normalize classes, isolate variants and map relay identifiers", async () => {
  const classes = normalizer.Time4oClassesToLiveres(responses.time4oClasses.body).classes;
  const relayClasses = [{ ...classes[0], id: "relay.1", className: "Relay-1", isRelay: true, legs: 1 }];
  const entries = structuredClone(responses.time4oEntries.body);
  const relayEntries = structuredClone(entries);
  relayEntries.data[0].raceClassId = "relay.1";
  relayEntries.data[0].leg = { number: 1 };
  const { transport, calls } = transportWith([
    json(entries, { ETag: '"entries"' }), unchanged(),
    json(entries), json(relayEntries, { ETag: '"relay"' }), unchanged()
  ]);
  const adapter = source("time4o", transport);
  const first = await adapter.getAllResults({ classes });
  assert.equal(first.data.results[0].className, "Fixture Open");
  const renamed = structuredClone(classes);
  renamed[0].className = "Renamed";
  const next = await adapter.getAllResults({ classes: renamed });
  assert.equal(next.changed, true);
  assert.equal(next.data.results[0].className, "Renamed");
  assert.equal((await adapter.getStartList({ classes })).data.className, "startlist");
  const relay = await adapter.getRelayResults({ classId: "relay.1", className: "Relay-1", classes: relayClasses });
  assert.equal(relay.data.relayresults[0].results.length, 1);
  assert.equal(new URL(calls[3].url).searchParams.get("raceClassId"), "relay.all");
  assert.equal((await adapter.getRelayResults({ classId: "relay.1", className: "Relay-1", classes: relayClasses })).changed, false);
});

test("unsupported special operations fail explicitly and Time4o hybrid splits use associated LiveRes", async () => {
  const { transport, calls } = transportWith([
    json({ status: "OK", className: "Open", results: [], splitcontrols: [] })
  ]);
  const emma = source("emma", transport);
  assert.throws(() => emma.getStartList(), error => error.kind === "unsupported");
  assert.throws(() => emma.getRelayResults({ className: "Relay" }), error => error.kind === "unsupported");
  const time4o = source("time4o", transport);
  assert.throws(() => time4o.getCourseResults({ courseId: 1 }), error => error.kind === "unsupported");
  assert.throws(() => time4o.getCourseSplits({ className: "Open", courseId: 1 }), error => error.kind === "unsupported");
  const hybrid = source("time4o", transport, { splitBaseUrl: "https://fixture.example/api.php", splitCompetitionId: 123 });
  await hybrid.getCourseSplits({ className: "Open", courseId: 1 });
  const url = new URL(calls[0].url);
  assert.equal(url.searchParams.get("comp"), "123");
  assert.equal(url.searchParams.get("method"), "getclasscoursesplits");
  assert.throws(() => hybrid.getCourseResults({ courseId: "bad" }), error => error.kind === "unsupported");
});

test("passing full-body recovery keeps the nonmatching conditional sentinel", async () => {
  const body = { status: "OK", passings: [], since: "", since_dbid: 0, since_control: 0 };
  const { transport, calls } = transportWith([unchanged(), json(body)]);
  assert.equal((await source("liveres", transport).getLastPassings()).changed, true);
  assert.deepEqual(calls.map(call => call.headers["If-None-Match"]), ['""', '""']);
});

test("passing cursor caches retain only the latest resource for each stream", async () => {
  const body = id => ({ status: "OK", passings: [], since: "2026-01-01 10:00:00",
    since_dbid: id, since_control: 31 });
  const { transport } = transportWith([json(body(1)), json(body(2)), json(body(3))]);
  const adapter = source("liveres", transport);
  let result = await adapter.getLastPassings();
  result = await adapter.getLastPassings({ cursor: result.cursor });
  await adapter.getLastPassings({ cursor: result.cursor });
  assert.equal(transport.snapshots.size, 1);
});

test("class and club adapters use provider-specific resources and preserve result options", async () => {
  for (const provider of ["liveres", "time4o", "emma"]) {
    const classPayload = provider === "time4o" ? responses.time4oEntries.body : {
      status: "OK", className: "Fixture Open", results: [], splitcontrols: []
    };
    const clubPayload = provider === "time4o" ? responses.time4oEntries.body : {
      status: "OK", clubName: "Fixture Club", results: []
    };
    const { transport, calls } = transportWith([
      json(classPayload, { ETag: '"class"' }), unchanged(),
      json(clubPayload, { ETag: '"club"' }), unchanged()
    ]);
    const adapter = source(provider, transport);
    const classes = normalizer.Time4oClassesToLiveres(responses.time4oClasses.body).classes;
    const classId = provider === "time4o" ? "fixture-class" : "Fixture Open";
    const clubId = provider === "time4o" ? "fixture-club" : "Fixture Club";
    const options = { classes, timeZone: "Europe/Oslo", includeTotal: true, noSplits: true };
    const first = await adapter.getClassResults({ classId, ...options });
    assert.ok(Array.isArray(first.data.results));
    assert.ok(Array.isArray(first.data.splitcontrols));
    assert.equal((await adapter.getClassResults({ classId, ...options })).changed, false);
    assert.ok(Array.isArray((await adapter.getClubResults({ clubId, ...options })).data.results));
    assert.equal((await adapter.getClubResults({ clubId, ...options })).changed, false);
    const classUrl = new URL(calls[0].url);
    const clubUrl = new URL(calls[2].url);
    if (provider === "liveres") {
      assert.equal(classUrl.searchParams.get("method"), "getclassresults");
      assert.equal(classUrl.searchParams.get("nosplits"), "true");
      assert.equal(classUrl.searchParams.get("includetotal"), "true");
      assert.equal(clubUrl.searchParams.get("method"), "getclubresults");
      assert.equal(clubUrl.searchParams.get("includetotal"), "true");
    } else if (provider === "time4o") {
      assert.equal(classUrl.searchParams.get("raceClassId"), classId);
      assert.equal(clubUrl.searchParams.get("organisationId"), clubId);
    } else {
      assert.equal(classUrl.pathname, "/fixture-event/classresults");
      assert.equal(clubUrl.pathname, "/fixture-event/clubresults");
    }
    assert.equal(calls[1].headers["If-None-Match"], provider === "time4o" ? "class" : '"class"');
  }
});

test("Time4o unchanged entries re-normalize when class metadata or time zone changes", async () => {
  const { transport } = transportWith([
    json(responses.time4oEntries.body, { ETag: '"entries"' }), unchanged(), unchanged()
  ]);
  const adapter = source("time4o", transport);
  const classes = normalizer.Time4oClassesToLiveres(responses.time4oClasses.body).classes;
  const first = await adapter.getClassResults({ classId: "fixture-class", classes, timeZone: "Europe/Oslo" });
  assert.equal(first.data.results[0].class, "Fixture Open");
  const renamed = structuredClone(classes);
  renamed[0].className = "Renamed";
  const next = await adapter.getClassResults({ classId: "fixture-class", classes: renamed, timeZone: "Europe/Oslo" });
  assert.equal(next.changed, true);
  assert.equal(next.data.results[0].class, "Renamed");
  assert.equal((await adapter.getClassResults({
    classId: "fixture-class", classes: renamed, timeZone: "Europe/Helsinki"
  })).changed, true);
});

test("Time4o normalized split metadata is independent of the source classes", async () => {
  const { transport } = transportWith([json(responses.time4oEntries.body)]);
  const classes = normalizer.Time4oClassesToLiveres(responses.time4oClasses.body).classes;
  classes[0].splitcontrols.push({ code: 31, name: "Radio" });
  const result = await source("time4o", transport).getClassResults({
    classId: "fixture-class", classes, timeZone: "Europe/Oslo"
  });
  result.data.splitcontrols[0].name = "Renderer mutation";
  assert.equal(classes[0].splitcontrols[0].name, "Radio");
});

test("Time4o club results resolve numeric class identifiers against normalized class metadata", async () => {
  const rawClass = structuredClone(responses.time4oClasses.body);
  rawClass.data[0].id = 123;
  const entries = structuredClone(responses.time4oEntries.body);
  entries.data[0].raceClassId = 123;
  const classes = normalizer.Time4oClassesToLiveres(rawClass).classes;
  classes[0].id = String(classes[0].id);
  const { transport } = transportWith([json(entries)]);
  const result = await source("time4o", transport).getClubResults({
    clubId: "fixture-club", classes, timeZone: "Europe/Oslo"
  });
  assert.equal(result.data.results[0].class, "Fixture Open");
});

test("Time4o club results re-normalize unchanged entries when classes change", async () => {
  const { transport } = transportWith([json(responses.time4oEntries.body, { ETag: '"club"' }), unchanged()]);
  const adapter = source("time4o", transport);
  const classes = normalizer.Time4oClassesToLiveres(responses.time4oClasses.body).classes;
  await adapter.getClubResults({ clubId: "fixture-club", classes, timeZone: "Europe/Oslo" });
  const renamed = structuredClone(classes);
  renamed[0].className = "Renamed";
  const result = await adapter.getClubResults({ clubId: "fixture-club", classes: renamed, timeZone: "Europe/Oslo" });
  assert.equal(result.changed, true);
  assert.equal(result.data.results[0].class, "Renamed");
});

test("empty class results need no split controls and invalid identifiers are rejected", async () => {
  const { transport } = transportWith([json({ results: [] })]);
  const adapter = source("emma", transport);
  assert.deepEqual((await adapter.getClassResults({ classId: "Empty" })).data.splitcontrols, []);
  assert.throws(() => adapter.getClassResults(), RetrievalError);
  assert.throws(() => adapter.getClubResults({ clubId: "" }), RetrievalError);
  assert.throws(() => adapter.getClassResults({ classId: NaN }), RetrievalError);
  assert.throws(() => adapter.getClassResults({ classId: "Open", intervalMs: -1 }), RetrievalError);
});

test("LiveRes class results revalidate internally through independent class-change validators", async () => {
  const body = { ...responses.liveresClassResults.body, lastchanged: 5, active: 1 };
  const changes = (lastchanged, active = 1) => ({ status: "OK", active,
    lastchanged: lastchanged === null ? [] : [{ class: "Fixture Open", lastchanged }] });
  const { transport, calls } = transportWith([
    json(body, { ETag: 'W/"results"' }),
    json(changes(5, 0), { ETag: 'W/"changes"', "X-LiveResults-Poll-After": "7" }),
    unchanged({ ETag: 'W/"changes"' }),
    json(changes(4), { ETag: 'W/"lower"' }), unchanged(),
    json(changes(null), { ETag: 'W/"missing"' }), json({ ...body, results: [], lastchanged: 0 }),
    json({ ...body, results: [], lastchanged: 0 })
  ]);
  const adapter = source("liveres", transport);
  const read = () => adapter.getClassResults({ classId: "Fixture Open" });
  const first = await read();
  first.data.results.length = 0;

  const unchangedResult = await read();
  assert.equal(unchangedResult.changed, false);
  assert.equal(unchangedResult.data.active, 0);
  assert.equal(unchangedResult.data.results.length, body.results.length);
  assert.equal(unchangedResult.meta.pollAfterMs, 7000);
  assert.equal(unchangedResult.meta.etag, 'W/"results"');
  assert.equal(unchangedResult.meta.validatedBy, "getClassChanges");
  unchangedResult.data.results.length = 0;
  const repeated = await read();
  assert.equal(repeated.changed, false);
  assert.equal(repeated.data.results.length, body.results.length);
  assert.equal(calls[2].headers["If-None-Match"], 'W/"changes"');

  // A lower timestamp still refetches, using the class-result validator.
  assert.equal((await read()).changed, false);
  assert.equal(calls[4].headers["If-None-Match"], 'W/"results"');
  assert.equal(new URL(calls[4].url).searchParams.get("method"), "getclassresults");
  // A class missing from the change list after a positive timestamp refetches to clear deleted results.
  const cleared = await read();
  assert.equal(cleared.changed, true);
  assert.deepEqual(cleared.data.results, []);
  // An empty class always fetches results, as legacy clients did.
  await read();
  assert.deepEqual(calls.map(call => new URL(call.url).searchParams.get("method")), [
    "getclassresults", "getclasseslastchanged", "getclasseslastchanged", "getclasseslastchanged",
    "getclassresults", "getclasseslastchanged", "getclassresults", "getclassresults"
  ]);
  assert.throws(() => source("emma", transport).getClassChanges(), RetrievalError);
});

test("LiveRes failed refetches retry results until a newer class change is stored", async () => {
  const body = { ...responses.liveresClassResults.body, lastchanged: 5 };
  const changes = { status: "OK", active: 1, lastchanged: [{ class: "Fixture Open", lastchanged: 6 }] };
  const { transport, calls } = transportWith([
    json(body), json(changes), new Response("", { status: 503 }),
    json(changes), json({ ...body, lastchanged: 6 }), json(changes)
  ]);
  const adapter = source("liveres", transport);
  const read = () => adapter.getClassResults({ classId: "Fixture Open" });
  await read();
  await assert.rejects(read(), error => error.httpStatus === 503);
  assert.equal((await read()).changed, true);
  assert.equal((await read()).changed, false);
  assert.equal(calls.length, 6);
});

test("LiveRes periodically revalidates class metadata even without a result timestamp change", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000000 });
  const body = { ...responses.liveresClassResults.body, lastchanged: 5 };
  const changes = { status: "OK", active: 1, lastchanged: [{ class: "Fixture Open", lastchanged: 5 }] };
  const { transport, calls } = transportWith([
    json(body, { ETag: 'W/"old"' }),
    json(changes),
    json({ ...body, splitcontrols: [{ code: 31, name: "New control" }] }, { ETag: 'W/"new"' })
  ]);
  const adapter = source("liveres", transport, { pollAfterMs: 60000 });
  await adapter.getClassResults({ classId: "Fixture Open" });
  t.mock.timers.setTime(1059999);
  assert.equal((await adapter.getClassResults({ classId: "Fixture Open" })).changed, false);
  t.mock.timers.setTime(1060000);
  const result = await adapter.getClassResults({ classId: "Fixture Open" });
  assert.equal(result.changed, true);
  assert.equal(result.data.splitcontrols[0].name, "New control");
  assert.equal(new URL(calls[1].url).searchParams.get("method"), "getclasseslastchanged");
  assert.equal(new URL(calls[2].url).searchParams.get("method"), "getclassresults");
  assert.equal(calls[2].headers["If-None-Match"], 'W/"old"');
});

test("native conditional GET preserves raw tags, metadata and independent cached snapshots", async () => {
  const { transport, calls } = transportWith([
    json({ classes: [{ className: "Original" }], rt: 9 }, {
      ETag: 'W/"opaque"', "X-LiveResults-Poll-After": "7", Date: "Thu, 01 Jan 2026 10:00:00 GMT"
    }),
    unchanged({ "X-LiveResults-Poll-After": "0" }),
    unchanged()
  ]);
  const first = await read(transport);
  first.data.classes[0].className = "Renderer mutation";
  const second = await read(transport);
  assert.equal(first.changed, true);
  assert.equal(second.changed, false);
  assert.equal(second.data.classes[0].className, "Original");
  assert.equal(second.meta.etag, 'W/"opaque"');
  assert.equal(second.meta.httpStatus, 304);
  assert.equal(first.meta.pollAfterMs, 7000);
  assert.equal(second.meta.pollAfterMs, 0);
  assert.equal(first.meta.serverDate, Date.parse("2026-01-01T10:00:00Z"));
  assert.equal(second.meta.serverDate, null);
  assert.ok(second.meta.receivedAt >= first.meta.receivedAt);
  second.data.classes.length = 0;
  const third = await read(transport);
  assert.equal(third.data.classes.length, 1);
  assert.equal(third.meta.pollAfterMs, 0, "A bodyless 304 retains the last interval when its header is absent");
  assert.deepEqual(calls.map(call => call.headers), [{}, { "If-None-Match": 'W/"opaque"' },
    { "If-None-Match": 'W/"opaque"' }]);
  assert.ok(calls.every(call => call.method === "GET" && call.cache === "no-store" &&
    call.credentials === "omit" && !call.signal.aborted));
});

test("a 200 is parsed even with a repeated tag, and a missing tag clears the previous validator", async () => {
  const { transport, calls } = transportWith([
    json({ value: 1 }, { ETag: '"same"', "X-LiveResults-Poll-After": "0" }),
    json({ value: 2 }, { ETag: '"same"' }),
    json({ value: 3 }),
    json({ value: 4 })
  ]);
  await read(transport);
  const repeated = await read(transport);
  assert.equal(repeated.changed, true);
  assert.equal(repeated.data.value, 2);
  assert.equal(repeated.meta.pollAfterMs, 60000, "A new body without interval metadata uses the configured default");
  assert.equal((await read(transport)).meta.etag, null);
  await read(transport);
  assert.deepEqual(calls[3].headers, {});
});

test("304 without a usable snapshot gets one full-body recovery, never a loop", async () => {
  const recovered = transportWith([unchanged(), json({ value: 1 }, { ETag: '"new"' })]);
  assert.equal((await read(recovered.transport)).data.value, 1);
  assert.deepEqual(recovered.calls.map(call => call.headers), [{}, {}]);
  const broken = transportWith([unchanged(), unchanged()]);
  await assert.rejects(read(broken.transport), error => error.kind === "protocol" && /after recovery/.test(error.message));
  assert.equal(broken.calls.length, 2);
  const noTag = transportWith([json({ value: 1 }), unchanged(), json({ value: 2 })]);
  await read(noTag.transport);
  assert.equal((await read(noTag.transport)).data.value, 2);
});

test("failed validation leaves the last successful snapshot and validator intact", async () => {
  const bad = [
    json({ status: "ERR", message: "Fixture error" }),
    new Response("{", { status: 200 }),
    json(null),
    json([]),
    ...["*", "bare", 'w/"lowercase-weak"'].map(value => json({ value: 2 }, { ETag: value })),
    ...["-1", "invalid", "1.5", "", "9999999999999999"].map(value =>
      json({ value: 2 }, { "X-LiveResults-Poll-After": value })),
    json({ value: 2, rt: null }),
    json({ value: 2, rt: -1 })
  ];
  const count = bad.length;
  const { transport, calls } = transportWith([
    json({ value: 1 }, { ETag: '"valid"' }), ...bad, unchanged()
  ]);
  await read(transport);
  for (let i = 0; i < count; i++)
    await assert.rejects(read(transport), error => error.kind === "protocol" && /liveres\/getClasses/.test(error.message));
  assert.equal((await read(transport)).data.value, 1);
  assert.ok(calls.slice(1).every(call => call.headers["If-None-Match"] === '"valid"'));
});

test("HTTP failures expose status and Retry-After without parsing an error page", async () => {
  const { transport } = transportWith([
    new Response("Not JSON", { status: 503, headers: { "Retry-After": "90" } }),
    new Response("Not JSON", { status: 404 })
  ]);
  await assert.rejects(read(transport), error =>
    error.kind === "http" && error.httpStatus === 503 && error.retryAfterMs === 90000);
  await assert.rejects(read(transport), error =>
    error.kind === "http" && error.httpStatus === 404 && error.retryAfterMs === null);
});

test("resource identity canonicalizes query ordering without crossing source, language, operation or URL variants", async () => {
  const { transport, calls } = transportWith([
    json({ value: 1 }, { ETag: '"base"' }), unchanged(),
    ...Array.from({ length: 6 }, () => json({ value: 2 }, { ETag: '"variant"' }))
  ]);
  await read(transport, { url: "https://fixture.example/api.php?b=2&a=1" });
  await read(transport, { url: "https://fixture.example/api.php?a=1&b=2#not-a-resource-selector" });
  for (const options of [
    { resource: { ...resource, provider: "emma" } },
    { resource: { ...resource, language: "fi" } },
    { resource: { ...resource, operation: "getRunners" } },
    { resource: { ...resource, competitionId: "2" } },
    { url: "https://fixture.example/api.php?a=1&b=2&pretty=1" },
    { url: "https://other.example/api.php?a=1&b=2" }
  ])
    await read(transport, { url: "https://fixture.example/api.php?a=1&b=2", ...options });
  assert.equal(calls[1].headers["If-None-Match"], '"base"');
  assert.ok(calls.filter((_, index) => index !== 1).every(call => !call.headers["If-None-Match"]));
});

test("caller cancellation excludes a late body from the cache", async () => {
  let release;
  const late = new Promise(resolve => { release = resolve; });
  const { transport, calls } = transportWith([
    json({ value: 1 }, { ETag: '"before"' }), late, unchanged()
  ]);
  await read(transport);
  const controller = new AbortController();
  const pending = read(transport, { signal: controller.signal });
  controller.abort();
  release(json({ value: 2 }, { ETag: '"late"' }));
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal((await read(transport)).data.value, 1);
  assert.equal(calls[2].headers["If-None-Match"], '"before"');
  await assert.rejects(read(transport, { signal: controller.signal }), { name: "AbortError" });
  assert.equal(calls.length, 3);
});

test("requests time out after 15 seconds and abort their fetch", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let requestSignal;
  const transport = new JsonTransport({
    fetch: (url, { signal }) => new Promise((resolve, reject) => {
      requestSignal = signal;
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    })
  });
  const pending = read(transport);
  t.mock.timers.tick(14999);
  assert.equal(requestSignal.aborted, false);
  t.mock.timers.tick(1);
  await assert.rejects(pending, error => error.kind === "timeout" && /liveres\/getClasses/.test(error.message));
  assert.equal(requestSignal.aborted, true);
});

test("the same timeout remains active while the response body is being read", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let reading = false;
  const transport = new JsonTransport({
    fetch: async (url, { signal }) => {
      const response = json({ value: 1 });
      response.json = () => new Promise((resolve, reject) => {
        reading = true;
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
      return response;
    }
  });
  const pending = read(transport);
  await Promise.resolve();
  assert.equal(reading, true);
  t.mock.timers.tick(15000);
  await assert.rejects(pending, error => error.kind === "timeout");
});

for (const provider of ["liveres", "time4o", "emma"]) {
  const fixture = responses[`${provider}Classes`];
  test(`${provider} classes normalize before use, retain raw validators and isolate viewers`, async () => {
    const tag = provider === "liveres" ? 'W/"fixture"' : '"fixture"';
    const { transport, calls } = transportWith([
      json(fixture.body, { ETag: tag }), unchanged(),
      json(fixture.body, { ETag: 'W/"weak"' }), unchanged()
    ]);
    const adapter = source(provider, transport);
    const first = await adapter.getClasses();
    assert.equal(first.data.status, "OK");
    assert.equal(first.data.classes[0].className, "Fixture Open");
    assert.equal(typeof first.data.classes[0].id, "string");
    if (provider === "liveres") {
      assert.deepEqual(first.data.courses, fixture.body.courses);
      assert.equal(first.data.numberOfRunners, "1");
    }
    if (provider === "time4o")
      assert.equal(first.data.classes[0].timingStartTimeSource, "Timing");
    first.data.classes[0].className = "Mutated";
    const second = await adapter.getClasses();
    assert.equal(second.changed, false);
    assert.equal(second.data.classes[0].className, "Fixture Open");
    assert.equal(second.meta.etag, tag);
    assert.equal(calls[1].headers["If-None-Match"], provider === "time4o" ? "fixture" : tag);
    await adapter.getClasses();
    await adapter.getClasses();
    assert.equal(calls[3].headers["If-None-Match"], 'W/"weak"', "Never strip weak prefixes");
    const other = transportWith([json(fixture.body)]);
    await source(provider, other.transport).getClasses();
    assert.deepEqual(other.calls[0].headers, {});
    assert.equal(new URL(calls[0].url).searchParams.has("last_hash"), false);
    const address = new URL(calls[0].url);
    if (provider === "liveres") {
      assert.equal(address.searchParams.get("comp"), "fixture-event");
      assert.equal(address.searchParams.get("lang"), "en");
      assert.equal(address.searchParams.get("method"), "getclasses");
    } else
      assert.equal(address.pathname, provider === "time4o" ? "/race/fixture-event/raceClass" : "/fixture-event/classes");
  });

  test(`${provider} accepts empty classes but rejects missing/invalid arrays without poisoning cache`, async () => {
    const arrayKey = provider === "time4o" ? "data" : "classes";
    const empty = { ...(provider === "liveres" ? { status: "OK" } : {}), [arrayKey]: [] };
    const invalid = { ...empty, [arrayKey]: [null] };
    const { transport } = transportWith([json(empty, { ETag: '"empty"' }), json({}), json(invalid), unchanged()]);
    const adapter = source(provider, transport);
    assert.deepEqual((await adapter.getClasses()).data.classes, []);
    await assert.rejects(adapter.getClasses(), error => error.kind === "protocol");
    await assert.rejects(adapter.getClasses(), error => error.kind === "protocol");
    assert.deepEqual((await adapter.getClasses()).data.classes, []);
  });
}
