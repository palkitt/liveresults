# JSON retrieval contract

## Status

Step 2 review specification. This document defines the target behavior; it does
not claim the transport or PHP migration is implemented. See the
[measured baseline](json-retrieval-baseline.md) for existing behavior.

Existing conversion behavior is protected by focused tests. The new
[HTTP acceptance suite](../web/js/tests/liveresults.http-contract.test.js)
targets an explicitly configured isolated API and is skipped without it.
Implement the PHP contract in Step 3 and the browser transport in Step 4.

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
  ETag retains the validator used for that request.
- `serverDate` is parsed HTTP Date in epoch milliseconds, or `null` if absent
  or unusable. It is not a fabricated server clock.
- `receivedAt` is the local completion timestamp after reading/validating the
  response. Separate freshness from whether results changed.
- `pollAfterMs` is a nonnegative integer. Zero means no automatic next poll.

Polling metadata precedence:

1. `X-LiveResults-Poll-After` response header, in whole seconds.
2. Legacy body `rt`, in whole seconds, if present.
3. Configured operation interval from the baseline.

Convert seconds to milliseconds once. Preserve zero as no automatic poll;
apply the provider's existing minimum only to positive intervals. A present
but malformed/negative interval is a protocol error, not an excuse to silently
poll faster or substitute success metadata.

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
  to avoid tied-row/batch-boundary loss are covered in Step 6, not hidden inside
  the HTTP validator.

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
unavailable, perform exactly one unconditional recovery GET. A second `304`
is a protocol error. Do not send wildcard validators from the transport.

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
| No validator | `200`, full JSON and ETag |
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
radio timestamp cursor, which selects the requested batch.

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
| Full invalidation | Change only course name, split definition, info, counts, active status, interval, runner name, deletion, or result | Step 3 deterministic PHP/data fixtures; not production mutations |
| Transport | No JSON parse on `304`, one cache-miss recovery, missing ETag, raw weak tags, Time4o exception, valid empty arrays, invalid JSON/API responses | Step 4 fake-fetch unit tests against actual transport |
| Ownership | Caller mutation isolation, resource variants, multiple viewers, Time4o metadata invalidation on unchanged entries | Step 4 transport/adapter tests |
| Lifecycle | Aborts, timeouts, late responses, retry reset/cap, `Retry-After`, one timer, pause/resume | Steps 4-5 with deterministic clocks |
| Passing delivery | Snapshot/delta transitions, retries, unchanged polls, tied timestamps/controls, batch limits | Step 6 stream tests |

Do not replace these gates with tests of fabricated transport implementations,
constant fixtures alone, or assertions of browser/framework behavior. Skipped
HTTP tests mean an unavailable environment, not verified endpoint compliance.

## 6. Validation commands

No new dependencies are required:

```powershell
node --test web\js\tests\liveresults.time4o.test.js web\js\tests\liveresults.http-contract.test.js
npx --no-install eslint web\js\tests\liveresults.time4o.test.js web\js\tests\liveresults.http-contract.test.js
```

For endpoint tests, configure an isolated, deterministic LiveRes test database
with a competition and stable update factor, then start the PHP API using its
normal configuration. Do not point this harness at a production competition.
It performs only GET/OPTIONS, but assumes stable responses during the run.

```powershell
$env:LIVERES_TEST_API_URL = 'http://127.0.0.1:8000/api/api.php'
$env:LIVERES_TEST_COMPETITION = '1'
node --test web\js\tests\liveresults.http-contract.test.js
Remove-Item Env:\LIVERES_TEST_API_URL, Env:\LIVERES_TEST_COMPETITION
```

Set both variables explicitly. If a URL is supplied without a valid numeric
competition ID, the suite fails rather than falling back to an arbitrary event.
PHP syntax checks and data-mutation invalidation tests remain Step 3 gates.
