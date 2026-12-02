const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createServer } = require("node:net");
global.window = { LiveResults: {} };
require("../liveresults.source.js");

const php = process.env.PHP_BINARY || "php";
const available = spawnSync(php, ["-n", "--version"], { encoding: "utf8" });
const initialState = {
  runnerName: "Fixture Runner", result: 120000, timestamp: "2026-01-01 10:20:00",
  courseName: "Fixture Course", splitName: "Radio", infoText: "",
  count: 1, active: 1, updateFactor: 1, deleted: false, ecardError: false
};

test("isolated LiveRes PHP endpoints", {
  skip: available.error?.code === "ENOENT" ? "Set PHP_BINARY to an available PHP CLI" : false,
  timeout: 120000
}, async t => {
  assert.equal(available.status, 0, available.stderr);
  const root = await fs.mkdtemp(path.join(__dirname, "liveres-php-"));
  let server;
  let serverLog = "";
  t.after(async () => {
    if (server && server.exitCode === null && server.signalCode === null) {
      const stopped = once(server, "exit");
      server.kill();
      await stopped;
    }
    assert.equal(path.dirname(root), __dirname);
    assert.ok(path.basename(root).startsWith("liveres-php-"));
    await fs.rm(root, { recursive: true, force: true });
  });
  await fs.mkdir(path.join(root, "api"));
  await fs.mkdir(path.join(root, "templates"));
  const web = path.resolve(__dirname, "..", "..");
  for (const name of ["api.php", "radioapi.php", "jsonresponse.php"])
    await fs.copyFile(path.join(web, "api", name), path.join(root, "api", name));
  await fs.copyFile(path.join(web, "templates", "emmalang_en.php"),
    path.join(root, "templates", "emmalang_en.php"));
  await fs.copyFile(path.join(__dirname, "fixtures", "classEmma.fixture.php"),
    path.join(root, "templates", "classEmma.class.php"));

  async function setState(changes = {}) {
    await fs.writeFile(path.join(root, "fixture.json"), JSON.stringify({ ...initialState, ...changes }));
  }
  await setState();
  await fs.writeFile(path.join(root, "reads.jsonl"), "");

  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  server = spawn(php, ["-n", "-d", "display_errors=0", "-d", "log_errors=1",
    "-S", `127.0.0.1:${port}`, "-t", root], { cwd: root, windowsHide: true });
  server.stderr.on("data", chunk => { serverLog += chunk; });
  const base = `http://127.0.0.1:${port}/api/`;

  async function request(method, parameters = {}, headers = {}, radio = false, verb = "GET") {
    const url = new URL(radio ? "radioapi.php" : "api.php", base);
    url.search = new URLSearchParams({ method, comp: "1", lang: "en", ...parameters });
    const response = await fetch(url, {
      method: verb, headers, cache: "no-store", signal: AbortSignal.timeout(5000)
    });
    const body = await response.text();
    return { response, body, data: body ? JSON.parse(body) : null };
  }

  let ready = false;
  let startupError;
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      const result = await request("getclasses", {}, {}, false, "OPTIONS");
      assert.equal(result.response.status, 204);
      ready = true;
      break;
    } catch (error) {
      startupError = error;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  assert.ok(ready, `PHP server did not start: ${startupError}\n${serverLog}`);
  t.beforeEach(() => setState());

  await t.test("Step 2 HTTP acceptance suite", async () => {
    const child = spawn(process.execPath, ["--test", path.join(__dirname, "liveresults.http-contract.test.js")], {
      env: { ...process.env, LIVERES_TEST_API_URL: new URL("api.php", base).href,
        LIVERES_TEST_COMPETITION: "1" },
      windowsHide: true
    });
    let output = "";
    child.stdout.on("data", chunk => { output += chunk; });
    child.stderr.on("data", chunk => { output += chunk; });
    const [code] = await once(child, "exit");
    assert.equal(code, 0, output + serverLog);
  });

  await t.test("the actual fetch adapter reads and revalidates the actual PHP classes endpoint", async () => {
    const source = window.LiveResults.createSource({
      provider: "liveres", baseUrl: new URL("api.php", base).href, competitionId: "1", language: "en"
    });
    const first = await source.getClasses();
    assert.equal(first.changed, true);
    assert.equal(first.data.classes[0].id, "Fixture Open");
    first.data.classes[0].className = "Renderer mutation";
    const second = await source.getClasses();
    assert.equal(second.meta.httpStatus, 304);
    assert.equal(second.changed, false);
    assert.equal(second.data.classes[0].className, "Fixture Open");
    await setState({ courseName: "Renamed Course" });
    const changed = await source.getClasses();
    assert.equal(changed.changed, true);
    assert.equal(changed.data.courses[0].Name, "Renamed Course");
    assert.equal(changed.data.hash, first.data.hash);
    assert.notEqual(changed.meta.etag, first.meta.etag);
  });

  await t.test("class, club and change adapters independently revalidate actual PHP responses", async () => {
    const source = window.LiveResults.createSource({
      provider: "liveres", baseUrl: new URL("api.php", base).href, competitionId: "1", language: "en"
    });
    const operations = [
      [() => source.getClassResults({ classId: "Fixture Open" }), 200, 200, "getClassChanges"],
      [() => source.getClubResults({ clubId: "Fixture Club" }), 200, 304, undefined],
      [() => source.getClassChanges(), 304, 304, undefined]
    ];
    for (const [operation, firstStatus, status, validatedBy] of operations) {
      const first = await operation();
      assert.equal(first.meta.httpStatus, firstStatus);
      assert.equal(first.changed, firstStatus === 200);
      const unchanged = await operation();
      assert.equal(unchanged.meta.httpStatus, status);
      assert.equal(unchanged.meta.validatedBy, validatedBy);
      assert.equal(unchanged.changed, false);
      assert.deepEqual(unchanged.data, first.data);
    }
  });

  await t.test("special result adapters revalidate actual PHP representations", async () => {
    const source = window.LiveResults.createSource({
      provider: "liveres", baseUrl: new URL("api.php", base).href, competitionId: "1", language: "en"
    });
    const operations = [
      () => source.getRelayResults({ className: "Fixture Relay" }),
      () => source.getAllResults(), () => source.getStartList(),
      () => source.getCourseResults({ courseId: 1 }),
      () => source.getCourseSplits({ className: "Fixture Open", courseId: 1 }),
      () => source.getSplitControls()
    ];
    for (const operation of operations) {
      const first = await operation();
      const unchanged = await operation();
      assert.equal(first.meta.httpStatus, 200);
      assert.equal(unchanged.meta.httpStatus, 304);
      assert.equal(unchanged.changed, false);
      assert.deepEqual(unchanged.data, first.data);
    }
  });

  await t.test("all mapped read representations support unchanged HTTP responses", async () => {
    for (const [method, parameters, radio = false] of [
      ["getclasses", {}], ["getclassresults", { class: "Fixture Open", unformattedTimes: "true" }],
      ["getclubresults", { club: "Fixture Club", unformattedTimes: "true" }],
      ["getrunners", {}], ["getclasseslastchanged", {}], ["getsplitcontrols", {}],
      ["getrelayresults", { class: "Fixture Relay", unformattedTimes: "true" }],
      ["getplainresults", { unformattedTimes: "true" }], ["getstartlist", {}],
      ["getclassresults", { class: "course::1", unformattedTimes: "true" }],
      ["getclasscoursesplits", { class: "Fixture Open", course: "1" }],
      ["getlastpassings", {}],
      ["getradiopassings", { code: "-2" }, true],
      ["getradiopassings", { code: "1000" }, true]
    ]) {
      const first = await request(method, parameters, {}, radio);
      assert.equal(first.response.status, 200, method + serverLog);
      assert.equal(first.data.status, "OK", method + first.body);
      const etag = first.response.headers.get("etag");
      assert.ok(etag, method);
      const unchanged = await request(method, parameters, { "If-None-Match": etag }, radio);
      assert.equal(unchanged.response.status, 304, method + unchanged.body);
      assert.equal(unchanged.body, "", method);
      if (first.data.hash && !["getplainresults", "getstartlist"].includes(method) &&
        (!radio || parameters.code === "-2")) {
        const legacy = await request(method, { ...parameters, last_hash: first.data.hash }, {}, radio);
        assert.equal(legacy.data.status, "NOT MODIFIED", method);
        assert.equal(legacy.response.headers.get("etag"), null, method);
      }
      if (method === "getsplitcontrols") {
        assert.equal(first.response.headers.get("cache-control"), "max-age=0");
        assert.equal(first.response.headers.get("x-liveresults-poll-after"), "0");
      }
    }
  });

  await t.test("metadata and row changes invalidate complete representations", async () => {
    for (const [method, parameters, change, unchangedLegacyHash] of [
      ["getclasses", {}, { courseName: "Renamed Course" }, true],
      ["getclasses", {}, { count: 2 }, false],
      ["getclasses", {}, { updateFactor: 2 }, true],
      ["getclassresults", { class: "Fixture Open" }, { splitName: "Renamed Radio" }, true],
      ["getclassresults", { class: "Fixture Open" }, { infoText: "New Info" }, false],
      ["getclassresults", { class: "Fixture Open" }, { active: 0 }, true],
      ["getclassresults", { class: "Fixture Open" }, { runnerName: "Renamed Runner" }, false],
      ["getclassresults", { class: "Fixture Open" }, { result: 120001 }, false],
      ["getclassresults", { class: "Fixture Open" }, { deleted: true }, false]
    ]) {
      await setState();
      const options = { ...parameters, unformattedTimes: "true" };
      const first = await request(method, options);
      await setState(change);
      const changed = await request(method, options, { "If-None-Match": first.response.headers.get("etag") });
      assert.equal(changed.response.status, 200, JSON.stringify(change));
      assert.equal(changed.data.status, "OK");
      assert.notEqual(changed.response.headers.get("etag"), first.response.headers.get("etag"));
      if (unchangedLegacyHash)
        assert.equal(changed.data.hash, first.data.hash, "The new ETag must cover fields absent from legacy hashes");
      if (change.deleted)
        assert.deepEqual(changed.data.results, []);
    }
    await setState();
  });

  await t.test("non-emitted subsecond changes leave a formatted representation unchanged", async () => {
    const first = await request("getclassresults", { class: "Fixture Open" });
    await setState({ result: 120001 });
    const unchanged = await request("getclassresults", { class: "Fixture Open" },
      { "If-None-Match": first.response.headers.get("etag") });
    assert.equal(unchanged.response.status, 304);
  });

  await t.test("empty passing representations get validators without a cached batch", async () => {
    await setState({ deleted: true });
    for (const [method, parameters, radio] of [
      ["getlastpassings", {}, false],
      ["getradiopassings", { code: "-2" }, true],
      ["getradiopassings", { code: "1000" }, true]
    ]) {
      const empty = await request(method, parameters, { "If-None-Match": '""' }, radio);
      assert.equal(empty.response.status, 200);
      assert.equal(empty.data.status, "OK");
      assert.deepEqual(empty.data.passings, []);
      assert.ok(empty.response.headers.get("etag"));
      const unchanged = await request(method, parameters,
        { "If-None-Match": empty.response.headers.get("etag") }, radio);
      assert.equal(unchanged.response.status, 304);
    }
  });

  await t.test("radio cursors survive conditional requests and empty deltas", async () => {
    const cursor = initialState.timestamp;
    const params = { code: "1000", last_hash: cursor };
    const legacy = await request("getradiopassings", params, {}, true);
    assert.equal(legacy.data.status, "NOT MODIFIED");
    assert.equal(legacy.response.headers.get("etag"), null);
    const empty = await request("getradiopassings", params, { "If-None-Match": '""' }, true);
    assert.equal(empty.data.status, "OK");
    assert.deepEqual(empty.data.passings, []);
    assert.equal(empty.data.hash, cursor);
    const unchanged = await request("getradiopassings", params,
      { "If-None-Match": empty.response.headers.get("etag") }, true);
    assert.equal(unchanged.response.status, 304);
    const reads = (await fs.readFile(path.join(root, "reads.jsonl"), "utf8")).trim().split("\n").map(JSON.parse);
    const calls = reads.filter(([name]) => name === "getRadioPassings").slice(-3);
    assert.deepEqual(calls.map(([, args]) => args), Array(3).fill(["1000", cursor, 100]));
  });

  await t.test("last-passing empty deltas retain their compound cursor", async () => {
    const params = { since: initialState.timestamp, since_dbid: "1" };
    const legacy = await request("getlastpassings", params);
    assert.equal(legacy.data.status, "NOT MODIFIED");
    assert.equal(legacy.response.headers.get("etag"), null);
    const empty = await request("getlastpassings", params, { "If-None-Match": '""' });
    assert.equal(empty.data.status, "OK");
    assert.deepEqual(empty.data.passings, []);
    assert.equal(empty.data.since, initialState.timestamp);
    assert.equal(empty.data.since_dbid, 1);
    const unchanged = await request("getlastpassings", params,
      { "If-None-Match": empty.response.headers.get("etag") });
    assert.equal(unchanged.response.status, 304);
  });

  await t.test("v2 cursors paginate ties and backlogs without skips or duplicates", async () => {
    const raw = "2026-01-01 10:20:00";
    const baseEvents = [
      { changedRaw: raw, dbid: 1, Control: 31 },
      { changedRaw: raw, dbid: 1, Control: 32 }
    ];
    const backlog = Array.from({ length: 230 }, (_, index) => ({
      changedRaw: raw, dbid: Math.floor(index / 3) + 2, Control: 31 + index % 3
    }));
    for (const [method, extra, radio, batchSize] of [
      ["getlastpassings", {}, false, 20],
      ["getradiopassings", { code: "-1" }, true, 100]
    ]) {
      await setState({ passings: baseEvents, timeDiff: 3600 });
      const options = { ...extra, cursor_v2: "1" };
      const first = await request(method, options, {}, radio);
      assert.equal(first.data.status, "OK");
      assert.deepEqual(first.data.passings.map(p => p.cursor_control), [32, 31]);
      assert.equal(first.data.since, radio ? raw : "2026-01-01 11:20:00");
      assert.equal(first.data.since_dbid, 1);
      assert.equal(first.data.since_control, 32);
      await setState({ passings: [...baseEvents, ...backlog], timeDiff: 3600 });
      let cursor = first.data;
      const delivered = [];
      const sizes = [];
      for (;;) {
        const params = { ...options, since: cursor.since, since_dbid: String(cursor.since_dbid),
          since_control: String(cursor.since_control) };
        const next = await request(method, params, {}, radio);
        assert.equal(next.response.status, 200);
        sizes.push(next.data.passings.length);
        delivered.push(...next.data.passings.map(p => [p.cursor_dbid, p.cursor_control]));
        if (!next.data.passings.length) {
          assert.equal(next.data.since, cursor.since);
          assert.equal(next.data.since_dbid, cursor.since_dbid);
          assert.equal(next.data.since_control, cursor.since_control);
          const unchanged = await request(method, params, { "If-None-Match": next.response.headers.get("etag") }, radio);
          assert.equal(unchanged.response.status, 304);
          assert.equal(unchanged.body, "");
          break;
        }
        cursor = next.data;
      }
      assert.deepEqual(delivered, backlog.map(event => [event.dbid, event.Control]));
      assert.deepEqual(sizes, radio ? [100, 100, 30, 0] : [...Array(11).fill(batchSize), 10, 0]);

      await setState({ passings: [...baseEvents, ...backlog], timeDiff: 3600 });
      const newest = await request(method, options, {}, radio);
      const count = radio ? 100 : 3;
      assert.equal(newest.data.passings.length, count);
      assert.deepEqual(newest.data.passings.map(p => [p.cursor_dbid, p.cursor_control]),
        [...backlog].reverse().slice(0, count).map(p => [p.dbid, p.Control]));
      assert.equal(newest.data.since_dbid, backlog.at(-1).dbid);
      assert.equal(newest.data.since_control, backlog.at(-1).Control);
    }
  });

  await t.test("v2 cursor validation, empty snapshots and radio forest compatibility", async () => {
    for (const [method, extra, radio] of [
      ["getlastpassings", {}, false], ["getradiopassings", { code: "-1" }, true]
    ]) {
      const options = { ...extra, cursor_v2: "1" };
      await setState({ deleted: true });
      const empty = await request(method, options, {}, radio);
      assert.equal(empty.data.status, "OK");
      assert.deepEqual(empty.data.passings, []);
      assert.deepEqual([empty.data.since, empty.data.since_dbid, empty.data.since_control], ["", 0, 0]);
      for (const bad of [
        { since: "2026-01-01 10:20:00" },
        { since: "2026-01-01 10:20:00' OR 1=1 --", since_dbid: "1", since_control: "31" },
        { since: "2026-02-30 10:20:00", since_dbid: "1", since_control: "31" },
        { since: "2026-01-01 10:20:00", since_dbid: "1 OR 1=1", since_control: "31" },
        { since: "2026-01-01 10:20:00", since_dbid: "1", since_control: "99999999999999999999999" },
        { since: "", since_dbid: "1", since_control: "0" }
      ]) {
        const invalid = await request(method, { ...options, ...bad }, {}, radio);
        assert.equal(invalid.response.status, 400, JSON.stringify(bad));
        assert.equal(invalid.response.headers.get("etag"), null);
      }
    }
    await setState();
    const legacy = await request("getradiopassings", { code: "-2" }, {}, true);
    const v2 = await request("getradiopassings", { code: "-2", cursor_v2: "1" }, {}, true);
    assert.deepEqual(v2.data, legacy.data);
    const badCode = await request("getradiopassings", { code: "1 OR 1=1", cursor_v2: "1" }, {}, true);
    assert.equal(badCode.response.status, 400);
  });

  await t.test("radio bib filters are inclusive and paginate only matching events", async () => {
    const timestamp = initialState.timestamp;
    const events = Array.from({ length: 330 }, (_, index) => ({
      changedRaw: timestamp, dbid: index + 1, Control: 31, bib: index % 3 - 1
    }));
    await setState({ passings: events });
    const options = { cursor_v2: "1", code: "-1", minbib: "0", maxbib: "0" };
    const snapshot = await request("getradiopassings", options, {}, true);
    assert.equal(snapshot.data.passings.length, 100);
    assert.ok(snapshot.data.passings.every(p => p.bib === "0"));
    assert.equal(snapshot.data.since_dbid, 329);
    let cursor = { since: timestamp, since_dbid: "0", since_control: "0" };
    const received = [];
    for (const size of [100, 10, 0]) {
      const batch = await request("getradiopassings", { ...options, ...cursor }, {}, true);
      assert.equal(batch.data.passings.length, size);
      assert.ok(batch.data.passings.every(p => p.bib === "0"));
      received.push(...batch.data.passings.map(p => p.cursor_dbid));
      if (size === 0) {
        assert.equal(batch.data.since_dbid, Number(cursor.since_dbid));
        const unchanged = await request("getradiopassings", { ...options, ...cursor },
          { "If-None-Match": batch.response.headers.get("etag") }, true);
        assert.equal(unchanged.response.status, 304);
      }
      cursor = { since: batch.data.since, since_dbid: String(batch.data.since_dbid),
        since_control: String(batch.data.since_control) };
    }
    assert.deepEqual(received, events.filter(p => p.bib === 0).map(p => p.dbid));
    for (const [bounds, expected] of [[{ minbib: "1" }, "1"], [{ maxbib: "-1" }, "-1"]]) {
      const filtered = await request("getradiopassings", { cursor_v2: "1", code: "-1", ...bounds }, {}, true);
      assert.equal(filtered.data.passings.length, 100);
      assert.ok(filtered.data.passings.every(p => p.bib === expected));
    }
    for (const v2 of [{}, { cursor_v2: "1" }]) {
      const forest = await request("getradiopassings", { code: "-2", minbib: "0", maxbib: "0", ...v2 }, {}, true);
      assert.equal(forest.data.passings.length, 110, "Forest remains an unbounded snapshot");
      assert.ok(forest.data.passings.every(p => p.bib === "0"));
      assert.equal(forest.data.since, undefined);
      const empty = await request("getradiopassings", { code: "-2", minbib: "10", ...v2 }, {}, true);
      assert.deepEqual(empty.data.passings, []);
      assert.notEqual(empty.data.hash, forest.data.hash);
    }
    for (const code of ["-1", "-2"]) {
      for (const bad of [{ minbib: "1 OR 1=1" }, { maxbib: "1.5" },
        { minbib: "99999999999999999999999" }, { minbib: "2", maxbib: "1" }]) {
        const invalid = await request("getradiopassings", { code, cursor_v2: "1", ...bad }, {}, true);
        assert.equal(invalid.response.status, 400);
        assert.equal(invalid.response.headers.get("etag"), null);
      }
    }
    const legacy = await request("getradiopassings", { code: "-1" }, {}, true);
    const ignored = await request("getradiopassings", { code: "-1", minbib: "invalid" }, {}, true);
    assert.deepEqual(ignored.data, legacy.data);
  });

  await t.test("production query construction uses complete tuples and correct offsets", () => {
    const script = `
      function mysqli_real_escape_string($c, $s) { return addslashes($s); }
      function mysqli_query($c, $q) { $GLOBALS['queries'][] = $q; return true; }
      function mysqli_fetch_array($r) { return false; }
      function mysqli_free_result($r) {}
      require 'classEmma.class.php';
      $e = (new ReflectionClass('Emma'))->newInstanceWithoutConstructor();
      $e->m_CompId = 1; $e->m_TimeDiff = 3600;
      $e->getLastPassings(20, '2026-01-01 11:20:00', 7, 32, true);
      $e->getLastPassings(3, null, 0, 0, true);
      $e->getRadioPassings(-1, '2026-01-01 10:20:00', 100, 7, 32, true);
      $e->getRadioPassings(-1, '', 100, 0, 0, true);
      $e->getRadioPassings(-1, '2026-01-01 10:20:00', 100, 7, 32, true, -1, 25);
      $e->getRadioPassings(-2, '', 100, 0, 0, false, 0, 25);
      $e->getRadioPassings(-1, '', 100);
      $e->getRadioPassings(-2, '', 100);
      echo json_encode($GLOBALS['queries']);
    `;
    const result = spawnSync(php, ["-n", "-r", script], {
      cwd: path.join(web, "templates"), encoding: "utf8", windowsHide: true
    });
    assert.equal(result.status, 0, result.stderr);
    const queries = JSON.parse(result.stdout);
    assert.match(queries[0], /\(results\.changed, runners\.dbid, results\.control\) > \('2026-01-01 10:20:00', 7, 32\)/);
    assert.match(queries[0], /results\.changed ASC, runners\.dbid ASC, results\.Control ASC/);
    assert.match(queries[1], /results\.changed DESC, runners\.dbid DESC, results\.Control DESC/);
    assert.match(queries[2], /\(results\.changed, results\.dbid, results\.control\) > \('2026-01-01 10:20:00', 7, 32\)/);
    assert.match(queries[2], /results\.changed ASC, results\.dbid ASC, results\.control ASC/);
    assert.match(queries[3], /results\.changed DESC, results\.dbid DESC, results\.control DESC/);
    assert.doesNotMatch(queries[3], /results\.changed > /);
    assert.match(queries[4], /runners\.bib >= -1 AND runners\.bib <= 25/);
    assert.ok(queries[4].indexOf("runners.bib >= -1") < queries[4].indexOf("limit 100"));
    assert.match(queries[5], /runners\.bib >= 0 AND runners\.bib <= 25\s+ORDER BY runners\.Club/);
    assert.doesNotMatch(queries[6], /runners\.bib [<>]=/);
    assert.doesNotMatch(queries[7], /runners\.bib [<>]=/);
  });

  await t.test("preflight does not load competition data", async () => {
    await fs.writeFile(path.join(root, "reads.jsonl"), "");
    for (const radio of [false, true]) {
      const preflight = await request(radio ? "getradiopassings" : "getclasses",
        { comp: "invalid" }, {}, radio, "OPTIONS");
      assert.equal(preflight.response.status, 204);
      assert.equal(preflight.body, "");
    }
    assert.equal(await fs.readFile(path.join(root, "reads.jsonl"), "utf8"), "");
  });

  await t.test("conditional validation retains the existing data-read path", async () => {
    await fs.writeFile(path.join(root, "reads.jsonl"), "");
    const first = await request("getclasses");
    const firstReads = await fs.readFile(path.join(root, "reads.jsonl"), "utf8");
    await fs.writeFile(path.join(root, "reads.jsonl"), "");
    const unchanged = await request("getclasses", {}, { "If-None-Match": first.response.headers.get("etag") });
    assert.equal(unchanged.response.status, 304);
    assert.equal(await fs.readFile(path.join(root, "reads.jsonl"), "utf8"), firstReads);
  });

  await t.test("API errors and invalid JSON are explicit and never validated as unchanged", async () => {
    await setState({ ecardError: true });
    const missing = await request("getclasscoursesplits", { class: "Fixture Open", course: "1" },
      { "If-None-Match": "*" });
    assert.equal(missing.data.status, "Error");
    assert.equal(missing.response.headers.get("cache-control"), "no-store");
    assert.equal(missing.response.headers.get("etag"), null);
    await setState({ courseName: 'Invalid " JSON' });
    const broken = await request("getclasses", {}, { "If-None-Match": "*" });
    assert.equal(broken.response.status, 500);
    assert.equal(broken.data.status, "ERR");
    assert.equal(broken.response.headers.get("etag"), null);
    assert.equal(broken.response.headers.get("cache-control"), "no-store");
    await setState();
  });

  await t.test("write and download paths do not acquire conditional semantics", async () => {
    const post = await request("getclasses", {}, { "If-None-Match": "*" }, false, "POST");
    assert.equal(post.response.status, 200);
    assert.equal(post.data.status, "OK");
    assert.equal(post.response.headers.get("etag"), null);
    const write = await request("setlastactive", {}, { "If-None-Match": "*" });
    assert.equal(write.response.status, 200);
    assert.equal(write.data.status, "OK");
    assert.equal(write.response.headers.get("etag"), null);
    assert.equal(await fs.readFile(path.join(root, "writes.log"), "utf8"), "1");
    const url = new URL("api.php", base);
    url.search = new URLSearchParams({ method: "getracesplitter", comp: "1", lang: "en",
      firststart: "3600000", interval: "6000" });
    const download = await fetch(url, { headers: { "If-None-Match": "*" } });
    assert.equal(download.status, 200);
    assert.equal(download.headers.get("etag"), null);
    assert.match(await download.text(), /Fixture Runner/);
  });

  assert.match(serverLog, /LiveResults JSON encoding failure/, "Invalid JSON must be logged");
  assert.doesNotMatch(serverLog, /PHP (?:Warning|Fatal error|Parse error|Deprecated)/);
});
