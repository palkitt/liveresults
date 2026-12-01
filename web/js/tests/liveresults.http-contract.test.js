const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const apiAddress = process.env.LIVERES_TEST_API_URL;
const competition = process.env.LIVERES_TEST_COMPETITION;
const origin = "https://liveres.live";
const intervalHeader = "x-liveresults-poll-after";

test("LiveRes conditional HTTP contract", {
  skip: apiAddress ? false : "Set LIVERES_TEST_API_URL and LIVERES_TEST_COMPETITION for an isolated API",
  timeout: 60000
}, async t => {
  assert.match(competition || "", /^\d+$/, "Set a numeric isolated competition ID");
  const address = new URL(apiAddress);
  assert.ok(["http:", "https:"].includes(address.protocol));
  address.searchParams.set("comp", competition);
  address.searchParams.set("method", "getclasses");
  address.searchParams.set("lang", "en");
  address.searchParams.delete("last_hash");
  address.searchParams.delete("pretty");

  async function request(parameters = {}, headers = {}, method = "GET") {
    const url = new URL(address);
    for (const [key, value] of Object.entries(parameters))
      url.searchParams.set(key, value);
    const response = await fetch(url, {
      method,
      headers: { Origin: origin, ...headers },
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(10000)
    });
    const body = await response.text();
    return { response, body };
  }

  function checkMetadata(response) {
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    const exposed = (response.headers.get("access-control-expose-headers") || "")
      .toLowerCase().split(",").map(value => value.trim());
    for (const name of ["etag", "date", "expires", "cache-control", intervalHeader])
      assert.ok(exposed.includes(name), `Expose ${name} to the viewer`);
    assert.ok(Number.isFinite(Date.parse(response.headers.get("date"))));
    assert.ok(Number.isFinite(Date.parse(response.headers.get("expires"))));
    assert.match(response.headers.get("cache-control") || "", /max-age=\d+/);
    assert.match(response.headers.get(intervalHeader) || "", /^\d+$/);
  }

  const initial = await request();
  assert.equal(initial.response.status, 200);
  assert.match(initial.response.headers.get("content-type") || "", /application\/json/);
  const payload = JSON.parse(initial.body);
  assert.equal(payload.status, "OK");
  assert.ok(Array.isArray(payload.classes));
  assert.equal(typeof payload.hash, "string");
  assert.ok(payload.hash.length > 0);
  const etag = initial.response.headers.get("etag");
  assert.equal(etag, `W/"${createHash("sha256").update(initial.body).digest("hex")}"`,
    "Hash the complete encoded representation, not selected result fields");
  checkMetadata(initial.response);
  assert.equal(Number(initial.response.headers.get(intervalHeader)), payload.rt);

  const strongTag = etag.slice(2);
  for (const [name, value] of [
    ["exact validator", etag],
    ["strong equivalent", strongTag],
    ["matching list", `"different", ${etag}`],
    ["comma inside a quoted opaque tag", `"other,tag", ${etag}`],
    ["wildcard", "*"]
  ]) {
    await t.test(name, async () => {
      const { response, body } = await request({}, { "If-None-Match": value });
      assert.equal(response.status, 304);
      assert.equal(body, "");
      assert.equal(response.headers.get("etag"), etag);
      checkMetadata(response);
    });
  }

  for (const value of ['"different"', "malformed", "", `${etag}, malformed`]) {
    await t.test(`HTTP precedence for nonmatching header ${JSON.stringify(value)}`, async () => {
      const { response, body } = await request(
        { last_hash: payload.hash }, { "If-None-Match": value });
      assert.equal(response.status, 200);
      assert.equal(JSON.parse(body).status, "OK");
      assert.ok(Array.isArray(JSON.parse(body).classes));
    });
  }

  await t.test("matching header takes precedence over mismatched legacy hash", async () => {
    const { response, body } = await request(
      { last_hash: "different" }, { "If-None-Match": etag });
    assert.equal(response.status, 304);
    assert.equal(body, "");
  });

  await t.test("legacy unchanged response remains JSON without a snapshot ETag", async () => {
    const { response, body } = await request({ last_hash: payload.hash });
    assert.equal(response.status, 200);
    assert.deepEqual(JSON.parse(body), { status: "NOT MODIFIED", rt: payload.rt });
    assert.equal(response.headers.get("etag"), null);
  });

  await t.test("pretty formatting has its own representation validator", async () => {
    const { response, body } = await request({ pretty: "1" }, { "If-None-Match": etag });
    assert.equal(response.status, 200);
    assert.notEqual(body, initial.body);
    assert.notEqual(response.headers.get("etag"), etag);
    assert.equal(response.headers.get("etag"),
      `W/"${createHash("sha256").update(body).digest("hex")}"`);
    assert.deepEqual(JSON.parse(body).classes, payload.classes);
  });

  await t.test("conditional-request preflight is bodyless and allowed", async () => {
    const { response, body } = await request({}, {
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "if-none-match"
    }, "OPTIONS");
    assert.equal(response.status, 204);
    assert.equal(body, "");
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    const methods = (response.headers.get("access-control-allow-methods") || "")
      .toUpperCase().split(",").map(value => value.trim());
    assert.ok(methods.includes("GET"));
    const headers = (response.headers.get("access-control-allow-headers") || "")
      .toLowerCase().split(",").map(value => value.trim());
    assert.ok(headers.includes("if-none-match"));
  });

  await t.test("invalid input is an explicit uncached error", async () => {
    const { response, body } = await request({ comp: "invalid" });
    assert.equal(response.status, 400);
    assert.equal(response.headers.get("etag"), null);
    assert.match(response.headers.get("cache-control") || "", /\bno-store\b/);
    const error = JSON.parse(body);
    assert.equal(error.status, "ERR");
    assert.equal(typeof error.message, "string");
    assert.ok(error.message.length > 0);
  });
});
