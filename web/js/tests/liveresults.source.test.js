const test = require("node:test");
const assert = require("node:assert/strict");
const { responses } = require("./fixtures/results-retrieval-baseline.json");

global.window = { LiveResults: { AjaxViewer: class AjaxViewer {} } };
require("../liveresults.time4o.js");
require("../liveresults.source.js");
const { JsonTransport, createSource } = window.LiveResults;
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
    ...options
  });
}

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
