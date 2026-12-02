# JSON retrieval contract

## Status

Steps 1-7 are accepted and committed. Step 8 verification and deployment
guidance are awaiting review. Hosted-provider, real-database and load checks
remain deployment gates.
See the [measured baseline](json-retrieval-baseline.md) for pre-migration behavior.

Existing conversion behavior is protected by focused tests. The new
[HTTP acceptance suite](../web/js/tests/liveresults.http-contract.test.js)
targets an explicitly configured isolated API and is skipped without it.
The [PHP endpoint harness](../web/js/tests/liveresults.php.test.js) now runs
that suite automatically against actual PHP emitters with a synthetic data
layer, without loading the database configuration or touching shared services.

## 1. Source operations

Create one source instance per viewer with immutable provider/base URL,
competition identifiers, language, and competition configuration. Use the
existing namespace/script loading approach; no new request library or build
system is required.

All operations return promises and accept an optional `AbortSignal`.
Identifiers below are opaque strings: names for LiveRes/Emma and provider IDs
for Time4o. Do not change row-level runner IDs or timing units as part of this
interface.

| Method | Additional inputs | Required successful data |
| --- | --- | --- |
| `getClasses` | None | `classes`, with objects containing `id` and `className`; retain supported course/count/info metadata |
| `getClassResults` | `classId`, `includeTotal`, `noSplits` | Class identity, `results`, `splitcontrols`, supported result metadata |
| `getClubResults` | `clubId`, `includeTotal` | Club identity and `results` |
| `getRunners` | None | `runners` |
| `getLastPassings` | `cursor` or `null` | `passings`, plus delivery/cursor fields described below |
| `getRadioPassings` | `code`, `cursor` or `null`, supported bib filters | `passings`, plus delivery/cursor fields |
| `getRelayResults` | `classId` | `relayresults`, class identity, leg count |
| `getStartList` | None | Grouped class/start-list `results` |
| `getAllResults` | `includeTotal`, optional `classMask` | Grouped class `results` |
| `getCourseResults` | `courseId`, `noSplits` | Course/class identity, `results`, `splitcontrols` |
| `getCourseSplits` | `classId`, `courseId` | Class identity, `results`, `splitcontrols` |
| `getSplitControls` | None | `splitcontrols`, where a mapped read is needed |

Defaults are `includeTotal: false`, `noSplits: false`, and no class mask.
Explicit options override defaults only where supported. Unsupported
operations/options reject with a descriptive unsupported-operation error;
they never silently route to another provider or return empty success.
An associated LiveRes course-split API is an explicit hybrid capability.

Expose capabilities using these operation names. Keep the provider differences
from the baseline: no Emma speaker runners and no Time4o last-passings stream.
Start registration uses `getRunners`; do not invent a second runners endpoint.
LiveRes class-change checks remain an internal optimization, not viewer-owned
polling or a validator for class-result data.

Adapters validate required raw arrays before normalization. A missing `data`
array is not the same as a valid empty array. Preserve the existing
LiveRes-oriented row model and source-specific timing conversions. Normalize
Emma class-name strings into class objects and `splitControls` into
`splitcontrols` before rendering. Legacy body `hash`, `rt`, and `lastchanged`
may remain available to old renderers but do not own transport cache/scheduling.

## 2. Successful response shape

Every snapshot operation resolves to:

```javascript
{
  changed: true,
  data: { /* validated, normalized LiveRes-oriented payload */ },
  meta: {
    httpStatus: 200,
    etag: '"opaque-validator"',
    pollAfterMs: 5000,
    serverDate: 1767259200000,
    receivedAt: 1767259200050
  }
}
```

- `changed` is true for an accepted `200` snapshot or re-normalization after
  dependent metadata changes. Do not infer unchanged data from a repeated ETag
  on `200`; validate and parse that body normally.
- `304` with an available snapshot resolves with `changed: false` and a fresh
  caller-owned copy of its data. It never means empty results.
- If Time4o class metadata changed, re-normalize retained raw entries even on
  `304`, returning `changed: true`. Include time-zone configuration in these
  normalization dependencies.
- A valid `200` with empty arrays is changed data and must clear obsolete rows.
- `meta.etag` is the exact raw response validator, or `null` if absent.
  Clear a previous validator after a `200` without one. A `304` that omits its
  ETag retains the validator used for that request. Malformed response ETags
  are protocol errors, not outgoing wildcard or invented validators.
- `serverDate` is parsed HTTP Date in epoch milliseconds, or `null` if absent
  or unusable. It is not a fabricated server clock.
- `receivedAt` is the local completion timestamp after reading/validating the
  response. Separate freshness from whether results changed.
- `pollAfterMs` is a nonnegative integer. Zero means no automatic next poll.
- LiveRes `getClassResults` performs the class-change check internally once
  the selected class/options have a stored positive `lastchanged`. If the
  selected entry still has exactly that timestamp, it resolves with
  `changed: false`, a fresh copy of the stored class data with the change
  list's `active` flag applied, and the change-list `httpStatus`,
  `pollAfterMs`, `serverDate` and `receivedAt`. Its `meta.etag` remains
  the class-result validator (never the change-list validator), and
  `meta.validatedBy` is `"getClassChanges"`. Any other timestamp (higher,
  lower, or missing, treated as `0`) and any stored `0` fetch the class
  results with their own validator. The observed timestamp is stored only
  after that fetch succeeds, so failed fetches are retried. The adapter also
  conditionally revalidates the full class representation at the configured
  classes interval (60 seconds in the main viewer), so metadata-only changes
  and deletions that do not alter the maximum timestamp cannot remain stale
  indefinitely. This adds one full class read per interval while polling.

Polling metadata precedence:

1. `X-LiveResults-Poll-After` response header, in whole seconds.
2. Legacy body `rt`, in whole seconds, if present.
3. Configured operation interval from the baseline.

Convert seconds to milliseconds once. Preserve zero as no automatic poll;
apply the provider's existing minimum only to positive intervals. A present
but malformed/negative interval is a protocol error, not an excuse to silently
poll faster or substitute success metadata. A bodyless `304` without new
interval metadata retains the last accepted interval, including zero; a fresh
`200` without any interval metadata uses the configured operation default.

### Passing delivery

Passing responses also have `delivery: "snapshot" | "delta"` and `cursor`.
`data.passings` uses the existing display-oriented passing fields; normalize
Emma's names/time fields in its adapter. Do not require unavailable runner IDs.

- Initial LiveRes last passings and Emma passings are snapshots.
- Subsequent LiveRes last passings and ordinary radio reads are deltas.
- Left-in-forest reads are snapshots, including the Time4o-derived view.
- Cursors are opaque provider/operation-specific values, distinct from ETags.
  A new request cursor identifies a different resource.
- Advance a cursor only after its batch is accepted into the stream's
  delivery queue; failed, cancelled, or obsolete responses cannot advance it.
- Cached delta responses must not enqueue the same batch again. Revisiting a
  stream starts a snapshot unless its own cursor/queue state is still retained.
- Empty unchanged deltas preserve the cursor and queue. Cursor changes needed
  to avoid tied-row/batch-boundary loss are separate from the HTTP validator.

## 3. Cache ownership and request lifecycle

Use native `fetch` with `cache: "no-store"` and explicit conditional headers.
The application owns validator/snapshot storage; do not rely on browser cache
freshness or a second implicit HTTP cache. Use public requests without cookies
(`credentials: "omit"`). Never add cache-busting timestamps to resource URLs.

Key a resource by provider, resolved base URL, competition ID, operation,
canonical identifiers/options, language/formatting, and cursor when applicable.
Normalize omitted defaults and query ordering so semantically identical
requests have the same key. Keep class-change and class-result resources
separate. Do not include an `AbortSignal` in identity.

Each cache entry keeps the raw payload, raw ETag, and normalization dependency
identity. Rendering receives independent data; table highlighting, sorting, or
animation cannot mutate cached snapshots or another viewer's data.

On `304`, never call JSON parsing. If the matching snapshot was evicted or is
unavailable, perform exactly one full-body recovery GET without the cached
validator. Normally this is unconditional; LiveRes passing reads use the
guaranteed-nonmatching tag described below to retain modern empty-batch
semantics. A second `304` is a protocol error. Do not send wildcard validators
from the transport.

Only the selected view generation can apply data or schedule another poll.
Changing/stopping a view clears its timer and aborts its request. Check the
generation again after all asynchronous work; abort alone does not exclude
late completions. A stream has at most one owned request/poll timer.
Class metadata must be available before dependent Time4o results normalize;
await it instead of using fixed delays.

### Time4o outgoing-header exception

Store and expose its exact raw ETag. For an observed strong quoted ETag
`"token"`, its adapter sends bare `token` as `If-None-Match`, matching the
measured endpoint behavior. Do not apply this transformation to LiveRes/Emma.
Weak ETags retain their exact syntax; no weak-tag stripping is authorized.
The raw validator must remain available if upstream behavior changes.

### Errors and retries

Reject network, timeout, non-success HTTP, API-level error, invalid JSON, and
invalid required-payload cases explicitly with source/operation context.
Distinguish unavailable capabilities and unexpected `304` from empty results.
Do not replace previous valid cache entries on failure.

The transport has a 15-second request timeout. Intentional caller cancellation
is an abort, not a notification or a retry of an obsolete stream. A timeout is
a reported failure. Preserve displayed results while marking stale/error state.

Retry only streams configured for automatic polling. Let `base` be their
effective interval and `n` the number of preceding consecutive failed attempts,
starting at zero. Delay is `min(base * 2^n, max(base, 60000))` milliseconds;
reset on success. Never retry a zero-interval one-shot automatically.
HTTP 429/503 `Retry-After`, when valid, is an additional minimum wait, not
permission to retry earlier. Honor both delta-seconds and HTTP-date forms.
Preserve auto-update, competition-date, inactivity, and provider interval gates.

## 4. LiveRes conditional HTTP contract

Apply this to mapped read endpoints without changing writes/downloads.

### Representation and headers

- Assemble the full successful legacy-compatible JSON body first. Compute its
  ETag from all encoded body bytes, including legacy fields, pretty formatting,
  metadata, courses, split controls, live status, and interval.
- Use a weak validator `W/"<sha256>"`: PHP hashes JSON before hosting-layer
  compression, so it must not advertise byte-identical compressed variants.
  The new ETag is a header, not a self-referential body field.
- Do not insert per-request body timestamps. Preserve existing legacy hashes.
- Return `ETag`, `Date`, cache/expiry headers, and
  `X-LiveResults-Poll-After` on both successful `200` and `304`.
- Keep existing interval-based cache lifetimes initially; do not emit negative
  max-age for zero-interval reads. Preserve hosting-layer `Vary` behavior.
- `304` has no body. A JSON `"NOT MODIFIED"` body is not an HTTP `304`.
- Errors have no ETag, use `Cache-Control: no-store`, and remain explicit errors.

### Header and legacy precedence

For successful GET representations:

| Request | Expected response |
| --- | --- |
| No validator | `200`, full JSON and ETag, except legacy empty passing responses described below |
| Matching strong or weak tag | `304`, empty body; GET uses weak comparison |
| List containing a matching tag | `304`; parse quoted opaque tags, including commas inside quotes |
| `If-None-Match: *` for an existing representation | `304`, even when arrays are empty |
| Nonmatching or malformed tag | `200`, full JSON |
| Matching `last_hash` only | Existing `200` / `"NOT MODIFIED"` JSON; do not attach a full-snapshot ETag to this abbreviated response |
| Both mechanisms | `If-None-Match` takes precedence; do not short-circuit using `last_hash` |

The presence of an empty/malformed `If-None-Match` still selects HTTP semantics;
it does not reactivate the query-hash shortcut. New clients do not send
`last_hash` as a cache validator. Existing radio timestamp cursors retain their
legacy meaning until Step 6 introduces the explicit cursor mapping. The
precedence rule applies to content-validation hashes only: never discard a
radio timestamp cursor, which selects the requested batch. Modern clients opt
into the separate v2 cursor described in section 9.

Legacy empty last-passing deltas and ordinary radio reads retain their
abbreviated `200` / `"NOT MODIFIED"` JSON without an ETag when no conditional
header is present. To receive a complete empty batch and its validator,
new LiveRes passing adapters must send `If-None-Match: ""` on the first request
for a resource/cursor and on full-body recovery. This valid empty entity-tag
cannot match a SHA-256 server validator, so it guarantees `200` with full JSON.
Later requests for that same resource use the actual ETag. This is a
LiveRes-only compatibility rule, not a transformation of Time4o/Emma tags.
Empty conditional batches preserve the supplied cursor.

### CORS

Read preflight responds `204` without database/result work or a body. Allow
origin `*`, GET/OPTIONS, and `If-None-Match`. Expose `ETag`, `Date`, `Expires`,
`Cache-Control`, and `X-LiveResults-Poll-After` on `200`/`304`.
Do not change authentication, write behavior, or enable credentialed requests.

## 5. Acceptance cases and activation

| Area | Cases | Executable gate |
| --- | --- | --- |
| Conversion preservation | Fixture class/entry pipeline, incomplete finish, metadata-dependent start/name, relay leg identities | Existing converter tests extended in Step 2 |
| HTTP semantics | Full `200`, exact/strong/weak/list/wildcard `304`, quoted commas, mismatch, malformed header, precedence, legacy shortcut, pretty variant | Opt-in HTTP suite added in Step 2; run against Step 3 isolated API |
| Header/error handling | Polling metadata, bodyless preflight, CORS exposure, uncached explicit bad-input response | Same HTTP suite |
| Full invalidation | Change only course name, split definition, info, counts, active status, interval, runner name, deletion, or result; retain validators when formatted bytes stay identical | Step 3 deterministic PHP/data fixtures; not production mutations |
| Passing compatibility | Empty initial/recovery batches with `If-None-Match: ""`, subsequent `304`, legacy abbreviated responses, unchanged radio/compound cursors | Step 3 PHP endpoint harness |
| Transport | No JSON parse on `304`, one cache-miss recovery, missing ETag, raw weak tags, Time4o exception, valid empty arrays, invalid JSON/API responses | Step 4 fake-fetch unit tests against actual transport |
| Ownership | Caller mutation isolation, resource variants, multiple viewers | Step 4 transport/adapter tests |
| Metadata dependencies | Time4o metadata invalidation on unchanged entries | Existing conversion tests; Step 5 result-adapter integration |
| Lifecycle | Aborts, timeouts, late responses, retry reset/cap, `Retry-After`, one timer, pause/resume | Steps 4-5 with deterministic clocks |
| Passing delivery | Snapshot/delta transitions, retries, unchanged polls, tied timestamps/controls, batch limits | Step 6 stream tests |

Do not replace these gates with tests of fabricated transport implementations,
constant fixtures alone, or assertions of browser/framework behavior. Skipped
HTTP tests mean an unavailable environment, not verified endpoint compliance.

## 6. Validation commands

No new dependencies are required:

```powershell
node --test web\js\tests\liveresults.source.test.js web\js\tests\liveresults.classes.test.js web\js\tests\liveresults.time4o.test.js web\js\tests\liveresults.php.test.js
npx --no-install eslint web\js\liveresults.source.js web\js\liveresults.js web\js\liveresults.radio.js web\js\liveresults.time4o.js web\js\messages.js web\js\tests\liveresults.source.test.js web\js\tests\liveresults.classes.test.js web\js\tests\liveresults.php.test.js
php -n -l web\api\jsonresponse.php
php -n -l web\api\api.php
php -n -l web\api\radioapi.php
php -n -l web\js\tests\fixtures\classEmma.fixture.php
```

The PHP harness uses `php` on PATH, or an explicit `PHP_BINARY` executable:

```powershell
$env:PHP_BINARY = 'C:\xampp2\php\php.exe'
node --test web\js\tests\liveresults.php.test.js
& $env:PHP_BINARY -n -l web\api\jsonresponse.php
Remove-Item Env:\PHP_BINARY
```

It copies the actual endpoints into a generated temporary web root and supplies
a fictional Emma data layer. Its owned PHP server binds only to loopback, uses
`-n` to avoid loading shared PHP configuration/extensions, and is stopped and
removed after the tests. Missing PHP explicitly skips the harness; other
startup/runtime failures fail it. A skipped run is not endpoint verification.
No database, credentials, PHP package, or shared XAMPP service is required.

For an additional real-database check, configure an isolated, deterministic
LiveRes test database with a competition and stable update factor, then start
the PHP API using its normal configuration. Do not point this harness at a
production competition.
It performs only GET/OPTIONS, but assumes stable responses during the run.

```powershell
$env:LIVERES_TEST_API_URL = 'http://127.0.0.1:8000/api/api.php'
$env:LIVERES_TEST_COMPETITION = '1'
node --test web\js\tests\liveresults.http-contract.test.js
Remove-Item Env:\LIVERES_TEST_API_URL, Env:\LIVERES_TEST_COMPETITION
```

Set both variables explicitly. If a URL is supplied without a valid numeric
competition ID, the suite fails rather than falling back to an arbitrary event.

### Step 3 evidence and remaining limits

- The isolated harness covers every migrated read, full-representation
  invalidation, zero polling intervals, conditional/legacy empty batches,
  CORS/preflight, explicit API/encoding errors, and write/download exclusions.
  Invalid generated JSON is logged and returns an uncached JSON error with
  HTTP `500`, rather than malformed success or an ETag. Existing API-level
  errors keep their legacy status/body and become uncacheable.
- A one-off comparison with Step 2 commit `f5e428f`, using the same synthetic
  data and checkout line endings, verified identical legacy response bytes for
  25 normal, hash-shortcut, and empty-delta cases. No query or row-builder
  changes were made.
- Conditional requests still execute the existing data-read and serialization
  path before hashing; the harness verifies identical classes data-layer calls
  for initial and unchanged requests. This reduces unchanged response body
  transfer to zero, **not database work**.
- A bounded local PHP 8.3 CLI sample of 100 decode-and-SHA-256 iterations over
  an 87,917-byte fictional 1,000-row body averaged approximately 1.34 ms.
  This measures only the added decode/hash work, not SQL, serialization,
  hosting compression, network latency, or production performance. Decoding
  also adds temporary memory use.
- Actual MySQL query timing, large live-event memory/latency, hosting-layer
  headers/compression, and deployed browser CORS remain staging/deployment
  checks. The local fixture result is not a substitute for these checks.

Deploy [the shared helper](../web/api/jsonresponse.php) before or atomically
with [the general API](../web/api/api.php) and
[the radio API](../web/api/radioapi.php). Step 3 itself left existing JavaScript
unchanged; Step 4 migrates classes only.

## 7. Implemented classes slice (Step 4 review)

[The shared source script](../web/js/liveresults.source.js) exports
`JsonTransport`, `RetrievalError`, and `createSource` on the existing
`LiveResults` namespace (or `Messages` on the message page). Load it after the
viewer, common helpers, and any Time4o converter, before constructing viewers.
At the end of Step 4, the source exposed `getClasses` only.

```javascript
const source = LiveResults.createSource({
  provider: "liveres",
  baseUrl: "api/api.php",
  competitionId: "1",
  language: "en"
});
const result = await source.getClasses({ signal: controller.signal });
```

For Time4o, pass the existing converter as
`normalizeTime4oClasses: viewer.Time4oClassesToLiveres.bind(viewer)`.
The adapter isolates outgoing strong-tag unquoting; stored/exposed ETags and
weak tags are unchanged. Emma names become `{ id, className }` objects before
the common renderer/sorter, and LiveRes retains course/count/info metadata.
An optional `pollAfterMs` sets the caller's existing fallback cadence: 60 seconds
for the main class menu, 30 seconds for the message page's combined runner cycle.

The transport owns raw snapshots per instance and canonical resource identity.
It validates JSON, provider arrays, intervals, and ETag syntax before replacing
a snapshot. Renderers receive separate normalized data. `304` never calls JSON
parsing; one cache-miss recovery is allowed. Requests use native fetch,
`cache: "no-store"`, `credentials: "omit"`, a 15-second timeout covering body
reading/recovery, and caller cancellation. Late aborted data cannot enter cache.
This requires browsers with fetch, AbortController/AbortSignal cancellation,
URL, and structuredClone support.

[The main viewer](../web/js/liveresults.js) now coalesces classes loads and owns
one classes timer outside the renderer. It uses response metadata, preserves
zero, bounds retry backoff, honors valid `Retry-After`, and splits long waits
to avoid browser timer overflow. Pause aborts the owned request; resume can
start a new request without accepting the old response. Failed loads preserve
the menu and set `classListError` with console reporting; broader localized
stale/error UI remains Step 5. No result-table lifecycle was migrated here.

[Scrolling](../web/followallscroll.php) and
[message-page](../web/js/messages.js) classes also use this adapter contract.
Scrolling still fetches classes once before creating its viewers. The message
page still uses its existing runner-owned 30-second cycle; runner retrieval
and its scheduler are deliberately not rewritten in this step.
Administrative control-editing reads remain outside this result-view migration.

Review follow-up: initial LiveRes club reads now use the same query-style
`api.php?comp=...&method=getclubresults` endpoint as their polling requests.
Previously the initial-load branch incorrectly used Emma's REST path for
every non-Time4o source, producing `api.php10002/clubresults` on localhost.
This is a routing fix only, not the Step 5 club transport migration. All 10
viewer tests pass, including initial/polling URL checks for all three providers
both locally and remotely, preserving multiday options.

### Verification and deployment

- 45 targeted Node tests passed with none skipped, including the nested HTTP
  contract suite against isolated PHP. The new tests cover transport failures,
  ownership, resource variants, all three classes adapters, one polling timer,
  retry limits, pause/resume, and cached render recovery.
- The actual fetch adapter was exercised against the actual isolated PHP
  endpoint for `200`, `304`, caller mutation isolation, and course-metadata-only
  invalidation with an unchanged legacy hash.
- Focused ESLint and syntax checks for the five changed PHP pages passed.
- A browser smoke test loaded the actual scripts and rendered all three menus
  against fictional loopback endpoints on another origin. Each provider made
  one initial `200`, one allowed `204` preflight, and one conditional `304`;
  the weak LiveRes, bare outgoing Time4o, and quoted Emma validators were
  confirmed. No poll remained after the zero-interval response. Its minimal
  DOM helper was not a replacement for full DataTables/navigation testing.
- No production event or private database was used. Full hosted-page
  navigation, live update latency, and deployment-specific CORS remain staging
  checks; the browser fixture does not establish upstream availability.

Deploy `liveresults.source.js` with the updated viewer/message scripts and all
five affected PHP page references, after the Step 3 server support. Script URLs
are versioned `20261201` to avoid stale cached clients missing the dependency.
Roll back these client assets/page references together if necessary; keep the
backward-compatible PHP support.

## 8. Class and club results (Step 5 review)

The shared source provides class and club result operations for all three
providers. The viewer owns a single selected-result request and timer,
cancels obsolete selections, retries failures, and awaits Time4o class
metadata. Normalization happens before rendering; unchanged Time4o entries are
re-normalized when classes or the time zone change. Empty results clear old
rows, and changed column structures rebuild the table while restoring named
column visibility and sorting. Other result views and live streams remain on
their previous retrieval paths.

Verification used synthetic provider responses and the isolated PHP fixture,
not a live event. The Node suite covers navigation, cancellation, retries,
revisits, metadata changes, empty results and structural rebuilds. An
interactive browser smoke used the actual viewer and DataTables scripts with
synthetic fetch responses: class rendering for all three providers, conditional
Time4o and Emma reads, LiveRes club rendering, structural column changes and
empty-to-populated transitions were exercised. Hosting-specific CORS and live
provider behavior remain deployment checks.

Deploy the updated viewer, source, language templates and page references
together; the affected viewer pages use version `20261201-3`.

## 9. Live streams (Step 6 review)

The shared source provides runners, last passings and radio passings. Start
registration uses runners; the message page fetches Time4o classes before
entries. Time4o left-in-forest is a runners-derived snapshot; other Time4o
radio controls and last passings, and Emma runners and radio reads, are
explicitly unsupported. Optional radio bib bounds are inclusive signed
integers; invalid or reversed bounds are errors. Legacy ordinary radio reads
without v2 retain their previous unfiltered behavior.

LiveRes incremental clients send `cursor_v2=1` and, after the initial snapshot,
`since`, `since_dbid` and `since_control`. The timestamp is adjusted event time
for last passings and raw database time for radio. Initial snapshots are
newest-first; subsequent bounded batches are oldest-first. The server returns
the largest tuple in the batch, preserves the supplied tuple for empty batches,
and includes each event's cursor tuple. V2 empty batches return full JSON even
without a conditional header; the client still sends the nonmatching sentinel
for compatibility. Radio `code=-2` remains a snapshot without v2 cursors.
Legacy clients retain their prior cursor behavior.

An accepted delta is queued once before its cursor advances. Unchanged deltas
do not replay; radio displays reverse delta batches and retains its latest 40
rows, while last-passing animations drain the complete accepted queue. Cursor
cache entries are bounded per stream. Stream polling owns cancellation, retry
backoff and selection parameters; closing the passing panel aborts its request.
Runners and registration retain their historical-competition polling behavior.

Cursor ordering assumes unique `(changed, dbid, control)` rows and database
timestamps representable at second precision. Updates backdated behind an
already accepted cursor cannot be recovered; this protocol is not a durable
event log. Validate these assumptions and query performance on an isolated
representative MySQL dataset before deployment.

The isolated PHP harness exercises pagination, ties, filters, empty and
conditional responses, and generated SQL with a synthetic data layer. Browser
smoke checks used actual viewer and DataTables scripts with synthetic radio,
last-passing and open-start responses, not a live database or hosted provider.
Hosting-specific CORS, upstream behavior, real SQL and load remain staging
checks.

Deploy both PHP endpoints and the updated competition data layer before or
atomically with the source, viewer, radio and message scripts and their page
references (version `20261201-4`). Roll clients back together if needed; the
legacy endpoint paths remain available.

## 10. Special results and dependent pages (Step 7 review)

Relay, grouped start-list and all-class views, course results, course splits,
and split-control reads use the shared source. LiveRes supplies these
operations directly; Time4o normalizes relay and grouped entries using class
metadata. Time4o course splits require an explicitly configured associated
LiveRes competition; its course results and split-control reads are
unsupported. Emma does not support these special result operations. An
unsupported selection reports an error instead of returning an empty result.

Course results use the managed result polling lifecycle without multiday
totals. Relay, grouped views and course splits remain one-shot reads. Changing
selection or pausing cancels in-flight reads; an incomplete one-shot selection
resumes when updates resume. A cached conditional response can render again
when revisiting a one-shot view. Time4o's grouped modes use separate cache
variants even when their upstream URL is identical. The standalone start-list
page uses the runners operation for its existing one-shot read.

The targeted Node suite passed 101 tests, including the isolated PHP fixture
and conditional requests for special adapters. Focused ESLint, changed PHP
page syntax checks and whitespace checks passed. Browser smoke checks used the
actual viewer and DataTables scripts with synthetic responses for grouped
views, relay, course views and the standalone start list. They did not exercise
a live database or hosted provider; staging and performance checks remain for
Step 8. The remaining jQuery requests in these scripts are the RaceSplitter
CSV download and message-related writes, outside this JSON-read migration.

Deploy the updated source, viewer, radio and Time4o scripts with their page
references, version `20261201-5`; roll client assets back together if needed.

## 11. Final verification, performance and rollout (Step 8 review)

The focused suite passed 101 tests with no skips, including actual PHP
endpoints running against an isolated synthetic data layer. Focused ESLint and
PHP syntax checks passed for the migrated scripts, endpoints, fixture and
changed pages. A browser on one loopback port made cross-origin requests to the
fixture PHP API on another: the initial classes response was `200`, the
exposed ETag could be sent in a preflighted conditional GET, and the response
was a bodyless `304` with exposed polling metadata. Actual viewer and
DataTables scripts rendered fixture data while navigating class to club and
back using the URL hash; the standalone start-list renderer also loaded a
runner. A browser request using the legacy `last_hash` returned the expected
`200`/`NOT MODIFIED` JSON. These checks do not prove deployed hosting,
HTTPS/proxy behavior or live provider compatibility.

### Comparable isolated measurements

The following compares the pre-migration PHP endpoint at commit `62f7486`
with the current endpoint, both running on loopback with the same one-runner
fixture and PHP CLI. Each unchanged case used 40 sequential requests after
three warmups. Bytes are response-body bytes only, without headers,
compression or CORS preflights; elapsed times include local HTTP and fixture
logging, not just server CPU.

| Unchanged operation | Initial body, both | Legacy `last_hash` body | Current `304` body | Fixture method calls per request, legacy/current | Median elapsed, legacy/current |
| --- | ---: | ---: | ---: | ---: | ---: |
| Classes | 283 B | 37 B | 0 B | 9 / 9 | 11.95 / 11.25 ms |
| Class-change list | 153 B | 49 B | 0 B | 4 / 4 | 10.00 / 9.82 ms |
| Class results, direct request | 502 B | 49 B | 0 B | 7 / 7 | 9.75 / 10.84 ms |

Twenty synthetic changed-class cycles were also observed: each used two
application requests (change list, then results), with median end-to-end
detection/read times of 32.22 ms for the legacy request sequence and 22.01 ms
for the current source. This excludes polling wait and browser rendering. The
small, single-process samples are not a production latency or CPU benchmark;
they show neither a reliable speedup nor real MySQL query costs.

The selected LiveRes class retains the lightweight change-list strategy.
Unlike the baseline, the source also revalidates the full class representation
after its configured class-list interval (initially 60 seconds) so metadata
changes not reflected in result timestamps are eventually detected. At a
five-second result interval this can replace approximately one of twelve
unchanged change-list checks per minute with a full class-result request.
The fixture's full request used seven data-layer method calls versus four for a
change check; constructing and hashing the full response also costs CPU even
when the body is not sent. Actual database work scales with the competition and
number of viewers. The approximate baseline request rates in the
[inventory](json-retrieval-baseline.md#5-polling-and-request-count-baseline)
remain useful, but the forced full revalidation is an additional server-cost
trade-off, not evidence that the old and new workloads are equivalent.

Before rollout, compare query counts, CPU, throughput and end-to-end update
latency using a representative isolated MySQL dataset, realistic concurrency,
and matching polling intervals. Explicitly decide whether the added periodic
full-read cost is acceptable; do not infer acceptance from the fixture
measurements. Validate the v2 cursor assumptions and backfill limits described
in section 9. If the cost is unacceptable, investigate an optimization without
silently weakening metadata freshness or switching all polls to direct full
reads.

### Staged deployment and rollback checklist

1. Back up the deployed release and deploy `api.php`, `radioapi.php`,
   `jsonresponse.php`, and the updated competition data layer together.
   Keep legacy hash/cursor support enabled. Do not deploy the new clients
   against old PHP endpoints.
2. On staging, exercise both legacy and modern GETs, including `200`, bodyless
   `304`, preflight and exposed headers through the actual HTTPS host, proxy
   and compression layers. Verify old clients and v2 cursor pagination against
   an isolated representative database.
3. Deploy the source, viewer, radio, Time4o and message scripts, language
   templates, and affected page references together. Use the versioned
   references from the committed pages (`20261201-5` for changed Step 7
   assets). Verify caches and CDNs serve a consistent release.
4. Smoke-test main and single-class views, class/club navigation, scrolling
   multi-viewers, radio, start registration, standalone start lists, and the
   message page. Test supported LiveRes, Time4o and Emma operations, upstream
   CORS/ETag behavior, cancellation, errors and update timing in staging.
5. If clients fail, roll back the JavaScript, page references and language
   assets as a matching set while retaining the backward-compatible PHP
   release. Verify legacy callers again. Removing old hashes or API fields is
   a separate change, not part of this rollout.
