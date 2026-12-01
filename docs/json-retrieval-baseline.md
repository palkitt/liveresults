# JSON retrieval inventory and baseline

## Status and scope

Step 1 of the JSON/ETag migration, prepared on 2026-12-01. This change documents
existing behavior and supplies synthetic fixtures; it does not change runtime
code. Review and commit this step before implementing the next one.

The target is uniform read-only result retrieval across LiveRes, Time4o, and
Emma, not identical provider capabilities or a rewrite of table rendering.
Public metadata requests below were read-only. No runner lists, class results,
personal records, credentials, or production database access were used for the
live measurements.

## 1. Sources and identifiers

| Source | General API base | Competition identifier | Class / club identifiers |
| --- | --- | --- | --- |
| LiveRes | Local `api/api.php`; hosted `https://api.liveres.live/api.php` | Numeric `comp` | Class and club names; `course::<number>` for course results |
| Time4o | `https://center.time4o.com/api/v1/` | Race UUID | `raceClassId` and `organisationId`, not display names |
| Emma | `https://api.orienteering.services/competitions/` | Competition ID in path | Class and club names in query |

Time4o relay class normalization adds `.1`, `.2`, etc. to class IDs; relay
overview requests replace `.1` with `.all`. Do not infer identity from display
names or discard these suffixes.

There are two IDs in hybrid competitions: the Time4o race ID and a LiveRes
competition ID (`LiveResID`). Time4o course-split views use the latter against
the LiveRes split API. Radio/start registration also has a separately assigned
`Time4oId` field. Resource keys must include the actual provider/base URL and ID.

Evidence: [viewer source configuration](../web/js/liveresults.js#L110),
[Time4o class normalization](../web/js/liveresults.time4o.js#L19),
[relay request](../web/js/liveresults.js#L4149),
[course-split request](../web/js/liveresults.js#L4421), and
[radio initialization](../web/radio.php#L158).

## 2. Operation and capability matrix

LiveRes methods below are query parameters to `api.php`, except radio reads,
which use `radioapi.php`. Time4o paths are relative to its API base. Emma paths
are relative to `competitions/{comp}/`.

`Not mapped` means no supported mapping is implemented by this client; it is
not a claim that every possible upstream endpoint has been exhaustively tested.

| Operation | LiveRes | Time4o | Emma |
| --- | --- | --- | --- |
| Classes | `getclasses` | `race/{race}/raceClass` | `classes` |
| Class results | `getclassresults&class={name}&unformattedTimes=true&nosplits={bool}`; optional `includetotal=true` | `race/{race}/entry?raceClassId={id}` | `classresults?class={name}` |
| Club results | `getclubresults&club={name}&unformattedTimes=true`; optional `includetotal=true` | `race/{race}/entry?organisationId={id}` | `clubresults?club={name}` |
| Speaker runner lookup | `getrunners` | `race/{race}/entry`, normalized with class metadata | Not supported; Emma speaker mode is disabled |
| Last passings | `getlastpassings&lang={lang}&since={timestamp}&since_dbid={id}` | Not mapped; polling disabled | `passings`, snapshot |
| Class-change check | `getclasseslastchanged` before fetching changed selected-class results | Not needed by current client | Not needed by current client |
| Relay overview | `getrelayresults&class={name}&unformattedTimes=true` | `race/{race}/entry?raceClassId={id.all}` | No dedicated mapping |
| All-class results | `getplainresults&unformattedTimes=true`; optional `includetotal=true` or `classmask={mask}` | All entries, grouped and sorted locally | Not mapped; links hidden |
| Grouped start list in results viewer | `getstartlist` | All entries, grouped and sorted locally | Not mapped; link hidden |
| Course results | `getclassresults&class=course::{number}` | Not mapped | Not mapped |
| Ecard/course splits | `getclasscoursesplits&class={name}&course={number}` | LiveRes split API using associated `LiveResID`, when available | Not mapped |
| Left in forest | `getradiopassings&code=-2&lang={lang}` on radio API | All entries filtered locally to status 9/10 | Not supported by radio page |
| Finish / radio passing stream | `getradiopassings&code={1000,-1,control}&lang={lang}` on radio API | No equivalent delta mapping; current Time4o handler filters entries for left-in-forest use | Not supported by radio page |
| Start registration | `getrunners` | All entries normalized with class metadata | Not supported by radio page |
| Standalone start-list page | `getrunners`, one-shot | Page currently initializes a LiveRes-only viewer | No page mapping |
| Split-control metadata | `getsplitcontrols`, used by control administration | Class metadata includes intermediate controls | No direct caller mapping |

Conditional options, identifiers, language, and formatting flags belong in the
resource key. Include legacy `pretty` formatting when deriving a validator for
an emitted representation.

Primary call-site evidence:

- [classes and speaker runners](../web/js/liveresults.js#L209)
- [last passings](../web/js/liveresults.js#L1581)
- [change checks](../web/js/liveresults.js#L1838)
- [class polling](../web/js/liveresults.js#L1918)
- [club polling](../web/js/liveresults.js#L2116)
- [initial class loading and special views](../web/js/liveresults.js#L2270)
- [initial club loading](../web/js/liveresults.js#L3599)
- [radio reads](../web/js/liveresults.radio.js#L8)
- [start registration](../web/js/liveresults.radio.js#L324)
- [standalone start-list read](../web/js/liveresults.radio.js#L670)

### Mapping inconsistencies to address in later steps

- Initial club loading has a Time4o path and an Emma-shaped fallback, whereas
  LiveRes club polling constructs the correct PHP query. Share one operation
  mapping instead of reproducing this discrepancy.
- Some AJAX calls use `dataTable: "json"` instead of `dataType: "json"`.
  The new transport should explicitly parse JSON rather than carry this typo.
- Time4o class/runner/entry conversion needs class metadata. Initial and
  unchanged entry responses must remain usable when that metadata changes;
  retaining only previously normalized output is not always sufficient.

These are inventory findings, not fixes included in Step 1.

## 3. Payloads, validation, and cursor semantics

| Operation / source | Current payload and change detection |
| --- | --- |
| LiveRes classes | `status`, class objects `{className,courses}`, course objects `{No,Name}`, info text, runner counts, `hash`, `rt`. Legacy MD5 excludes the emitted course-name list. |
| LiveRes class/course results | `className`, distance, split controls, optional course name, results, `lastchanged`, info text, `hash`, `rt`, `active`. Legacy hash covers result rows and info text, not the complete representation. |
| LiveRes club results | `clubName`, `numSplits`, results, `hash`, `rt`. Snapshot; legacy hash is based on result rows. |
| LiveRes runners | `runners`, `hash`, `rt`, `active`. Rows include runner ID, class, club, bib, status, start, card/check fields. |
| LiveRes change check | Per-class maximum result-change timestamps, `hash`, `rt`, `active`. Separate resource from class results despite sharing `lastClassHash` in the viewer. |
| LiveRes relay | `relayresults: [{leg,results}]`, class name, legs, hash, interval. One-shot viewer request. |
| LiveRes grouped results/start list | `results: [{className,distance,results}]`, view name, hash, interval. PHP emits hashes but does not check `last_hash` in these two branches. |
| LiveRes course splits | Class name, split controls, results, interval. No existing hash check; one-shot viewer request. |
| Time4o classes / entries | `{data:[...]}` with HTTP ETag, no API `status` or `rt`; viewer synthesizes these. Existing converters produce the LiveRes-oriented model. Entry times are converted from milliseconds to centiseconds. |
| Emma classes | `{classes:["name",...]}` with HTTP ETag; viewer supplies status and interval. |
| Emma class / club results | Viewer consumes result snapshots; class handling accepts either `splitcontrols` or `splitControls`. Full upstream result shapes were not captured in live checks. |
| Emma last passings | Snapshot consumed as `passings`, with `name`, `wallClock`, `time`, class/control information. Viewer formats times and replaces the displayed top three. |

### Passing streams are not ordinary snapshot caches

- LiveRes last passings: initial query returns up to 3 newest rows; subsequent
  queries return up to 20 rows ordered oldest-first. Cursor is the largest
  `(Changed, dbid)` returned as `since` / `since_dbid`. Empty deltas return HTTP
  `200` with `{"status":"NOT MODIFIED","rt":...}`.
- The database orders tied rows additionally by control, but that control is
  absent from the cursor. Multiple controls for one runner at one timestamp
  across a batch boundary need a focused regression case before migration.
- LiveRes radio `code=-2`: full left-in-forest snapshot with a content hash.
- Other radio codes: `last_hash` is a raw timestamp cursor, not a hash. Queries
  use strict `changed > cursor`, newest-first, limit 100. Equal-timestamp and
  burst-over-limit behavior requires testing; do not assume lossless delivery.
- Last-passings rendering queues deltas, caps backlog at 20, and displays three
  lines. Radio rendering keeps up to 40 rows. Preserve UI limits separately
  from transport delivery guarantees.

Evidence: [PHP last passings/classes](../web/api/api.php#L119),
[PHP class/relay/split/runner responses](../web/api/api.php#L383),
[PHP grouped results](../web/api/api.php#L503),
[PHP change check](../web/api/api.php#L593),
[radio response and cursor](../web/api/radioapi.php#L33),
[last-passings query](../web/templates/classEmma.class.php#L833),
[radio query](../web/templates/classEmma.class.php#L910), and
[Time4o conversions](../web/js/liveresults.time4o.js#L145).

## 4. Entry points and compatibility boundaries

| Caller | Current sequence / requirement |
| --- | --- |
| Main viewer | Constructor registers document-ready/hash handling. PHP starts classes, optionally runners/passings, then assigns further configuration. Single-class/club startup waits 500 ms rather than awaiting classes. |
| Hash navigation | Schedules class/club/relay selection after 100 ms or 500 ms for Time4o. Clearing a timer does not abort an already running request. |
| Scrolling view | Loads classes once, then creates one viewer per selected class. Each starts its own result lifecycle; class metadata is assigned to Time4o viewers. Isolation matters. |
| Radio | Loads Time4o classes first but waits a fixed 500 ms before starting radio/start registration. LiveRes begins without that dependency. |
| Standalone start list | One `getrunners` request; no periodic refresh in `updateStartList`. |
| Messages | Separate `Messages.AjaxViewer`. Time4o classes then all entries are read every 30 seconds; messages poll separately every 5 seconds. Converters extend either namespace. Migrate only the class/entry dependencies, not message APIs or writes. |
| Other legacy consumers | Entry/card-change and administration pages also consume `getrunners`, `getclasses`, and `getsplitcontrols`. Card-change confirmation polls runners with `last_hash` and matches bib/card fields. Preserve PHP contracts; no unrelated UI refactor. |

Server-rendered competition listing/metadata requests are separate from the
viewer JSON lifecycle and are compatibility context, not a new migration
workstream. RaceSplitter downloads, message APIs, test-result searches, and
administrative writes remain outside scope.

Evidence: [main startup](../web/followfull.php#L312),
[hash handling](../web/js/liveresults.js#L163),
[scrolling initialization](../web/followallscroll.php#L270),
[radio startup](../web/radio.php#L194),
[message dependency reads](../web/js/messages.js#L421), and
[control metadata callers](../web/adm/radiocontrols.php#L35), and
[card-change confirmation](../web/ecardchange.php#L252).

## 5. Polling and request-count baseline

### Configured timing, not measured browser traffic

| Stream | LiveRes hosted / local | Time4o | Emma |
| --- | --- | --- | --- |
| Selected-class results/change checks | 5 s / 2 s initially; PHP `rt` can override | 3 s | 10 s |
| Club results | 20 s initially; PHP `rt` can override | 20 s | 20 s |
| Classes | 60 s initially; PHP `rt` can override | 60 s | 60 s |
| Speaker runners | Uses class interval, initially 60 s | 60 s | Disabled |
| Last passings | Shares results interval; PHP `rt` can override | Disabled | At least 10 s |
| Radio/start registration | 5 s / 2 s initially; PHP `rt` can override | 15 s | No supported page |

LiveRes server base intervals: classes/relay/course splits 60 s; club 20 s;
grouped start list/all-class results 120 s; split controls 0 s; most other reads
5 s hosted or 2 s on localhost. Actual `rt` is
`round(baseInterval / updateFactor + 0.4)`, read from the database, and
`Cache-Control` max-age / `Expires` use `rt - 1`. The earlier specific-method
branches take precedence over the localhost default.

Successful result/class/last-passing loops generally stop outside
`isCompToday()`; error paths can still reschedule. Radio and start registration
have their own repeat behavior. Inactivity, auto-update controls, and animation
waits also affect scheduling.

For a successful stream with interval `I` seconds and response/handler time
`R`, approximate requests/minute are `60 / (I + R)`, not exactly `60 / I`.
Ignoring `R`, update-factor changes, errors, cache effects, and navigation:

| Scenario | Code-derived steady-state upper approximation |
| --- | --- |
| LiveRes normal selected class, classes + passings enabled | 1 classes + 12 change checks + 12 passing polls = 25/min; selected-class changes add result fetches |
| Same view with speaker lookup | Approximately 1 additional runner-list request/min |
| Time4o selected class + classes | 20 entry polls + 1 classes = 21/min |
| Emma selected class + classes + passings | 6 results + 1 classes + 6 passings = 13/min |
| Club results alone | 3/min; classes/passings, if enabled, are additional |
| LiveRes radio alone | 12/min; Time4o radio approximately 4/min plus classes |

These counts assume an actively refreshing competition. The historical public
competitions used below do not demonstrate live-event polling.

Startup application reads: classes plus selected results, optionally last
passings and speaker runners. Scrolling uses one class-list request plus one
result request per viewer. Browser preflights may add network requests;
Time4o's sampled preflight max-age is zero. No browser request trace was
collected, so these are architectural baselines, not observed request totals.

Evidence: [viewer defaults](../web/js/liveresults.js#L38),
[server intervals](../web/api/api.php#L16),
[header interval calculation](../web/api/api.php#L1207),
[date gating](../web/js/liveresults.common.js#L8), and
[class-result scheduling](../web/js/liveresults.js#L3306).

## 6. Public HTTP measurements

Sampled on 2026-12-01 using `Origin: https://liveres.live`, Node's native fetch
and curl. Only competition metadata and class lists were fetched. Measurements
are single observations, not load tests or latency percentiles.

Endpoints:

- LiveRes: `https://api.liveres.live/api.php?comp=11400&method=getclasses&lang=en`
- Time4o: `https://center.time4o.com/api/v1/race/a34b5d3b-5683-4ca9-8038-71a6896e6e7c/raceClass`
- Emma: `https://api.orienteering.services/competitions/41151/classes`

### Response observations

Bytes below are decoded body bytes, excluding headers, unless stated otherwise.

| Request | Status | Body bytes | Observed elapsed time |
| --- | --- | --- | --- |
| LiveRes initial classes, 4 classes | 200 | 917 | 639 ms |
| LiveRes same URL with a probe `If-None-Match` (no ETag was supplied by server) | 200 | 917 | 31 ms |
| LiveRes matching legacy `last_hash` | 200 | 37 | 28 ms |
| Time4o initial classes, 2 classes | 200 | 993 | 279 ms |
| Time4o exact quoted ETag echoed | 200, same ETag | 993 | 146 ms |
| Time4o bare/unquoted ETag, follow-up sample | 304 | 0 | 200 ms |
| Emma initial classes, 5 class-name strings | 200 | 92 | 215 ms |
| Emma exact quoted ETag echoed | 304 | 0 | 38 ms |

Separate `curl --compressed` samples measured **wire body** sizes of 373 bytes
for LiveRes classes and 56 bytes for its legacy unchanged JSON (87 ms and 74 ms
respectively). Compression can make a tiny unchanged body larger than its
decoded 37 bytes. Time4o curl samples transferred 993 bytes for quoted-validator
`200` and zero for bare-validator `304`. These figures exclude headers,
preflight traffic, and connection overhead.

Initial and subsequent timings include different connection setup costs and
must not be interpreted as server processing-time comparisons.

### ETag/CORS observations

| Source | Response cache/ETag behavior | Conditional-request preflight |
| --- | --- | --- |
| LiveRes | No ETag. `max-age=59`, `Expires`; exposes only `Date`; allows origin `*` | OPTIONS returned 200 with the full 917-byte classes body, but no allow-methods/allow-headers for `If-None-Match`: insufficient for browser conditional requests |
| Time4o | Quoted ETag; `no-cache, private`; exposes `Etag, Date`; allows origin `*` | 204, allows GET and `if-none-match`, max-age 0 |
| Emma | Quoted ETag; `public, max-age=30, stale-while-revalidate=30, stale-if-error=600`; exposes `date,etag`; allows origin `*` | 204, allows GET and `if-none-match` among other methods/headers |

**Time4o compatibility finding:** exact quoted `If-None-Match` produced `200`
repeatedly with unchanged data and validator, whereas a bare value produced
`304`. This was reproduced in Node and curl. For curl, pass the header through
stdin: Windows native argument parsing can strip literal quotes and otherwise
make a supposedly quoted test misleading.

The current viewer already strips quotes on several Time4o result paths but
preserves them on some class/runner paths. A globally exact-echo policy would
therefore regress successful Time4o conditional requests. Proposed Step 2
adjustment: retain the raw server validator, but specify and test an isolated
Time4o outgoing-header compatibility rule for the observed strong quoted tags.
Do not strip quotes globally or assume a weak-validator transformation.

### Browser confirmation

After permissions were granted, targeted browser fetches from the
`https://liveres.live` origin confirmed:

| Source | Initial classes | Explicit conditional request |
| --- | --- | --- |
| LiveRes | 200, 917 decoded body bytes, no ETag | Browser rejected preflight because `if-none-match` is not allowed |
| Time4o | 200, 993 decoded body bytes, quoted ETag exposed | Quoted validator: 200/993 bytes; bare validator: 304/0 bytes |
| Emma | 200, 92 decoded body bytes, quoted ETag exposed | Quoted validator: 304/0 bytes |

These requests used `cache: "no-store"` to isolate server/CORS behavior from
the browser's stored HTTP responses. The origin was established with the
site's favicon document; no live result view or runner payload was loaded.
This confirms the header compatibility findings, not full application polling,
browser-managed cache revalidation, or navigation behavior.

### Reproduction

For a selected endpoint from the list above:

```powershell
$url = 'https://api.orienteering.services/competitions/41151/classes'
curl.exe --silent --show-error --max-time 25 --dump-header - --output NUL `
  --header 'Origin: https://liveres.live' `
  --write-out 'status=%{http_code} bytes=%{size_download} seconds=%{time_total}\n' $url
```

Copy its current ETag exactly, including its quotes, into the stdin header:

```powershell
'If-None-Match: "replace-with-current-etag"' |
  curl.exe --silent --show-error --max-time 25 --dump-header - --output NUL `
    --header '@-' --header 'Origin: https://liveres.live' $url
```

For the Time4o compatibility comparison, repeat with only the surrounding
quotes removed. Test preflight independently:

```powershell
curl.exe --silent --show-error --max-time 25 --dump-header - --output NUL `
  --request OPTIONS --header 'Origin: https://liveres.live' `
  --header 'Access-Control-Request-Method: GET' `
  --header 'Access-Control-Request-Headers: if-none-match' $url
```

Do not substitute private competitions or persist runner payloads in fixtures.

## 7. Fixtures and verification prerequisites

[Synthetic baseline fixtures](../web/js/tests/fixtures/results-retrieval-baseline.json)
describe representative current shapes for all three class sources, entries,
results, runners, passings, and legacy unchanged responses. They are hand-built
from the current PHP emitters and JavaScript consumers, not production
captures. Identifiers, names, card values, and timestamps are fictional.
Validators are opaque fixture tokens, not calculated hashes or asserted future
contracts. Step 2's converter regression tests now consume these examples;
runtime implementation does not.

The target [retrieval contract](json-retrieval-contract.md) specifies response
ownership, HTTP/legacy precedence, cancellation, and the Time4o exception.

Step 2 should extend focused cases for weak/list/wildcard validators,
invalid JSON, HTTP/API errors, cancellation, cached revisits, metadata
dependencies, field-only invalidation, and cursor boundaries. Endpoint HTTP
tests require a deterministic fixture database or an injectable read boundary,
not mutations to a live competition.

Available validation:

- Node v22.20.0 and existing `node_modules`.
- `node --test web\js\tests\liveresults.time4o.test.js`: 4 passed, 0 failed.
- One-off fixture validation: all 12 response envelopes parse and the Time4o
  class/entry examples convert with the current helpers, including expected
  class identity, status, start time, and millisecond-to-centisecond conversion.
- All relative documentation targets exist; both new files pass whitespace
  checks.
- Existing ESLint configuration; no dependency installation was performed.

Limitations:

- PHP is not on PATH. PHP syntax and endpoint integration tests were not run.
- No isolated PHP/MySQL test environment or server/query instrumentation was
  established. Query costs and end-to-end live update latency are unmeasured.
- Existing code shows change checks still query grouped maximum timestamps;
  current JSON hashes are generally calculated after database reads and
  serialization. ETag support alone must not be presented as reduced DB work.
- Targeted browser CORS/conditional-fetch checks passed as described above.
  Full application navigation, polling traces, and browser-managed cache
  revalidation remain untested.
- Upstream full result, relay, and passing payloads were not fetched. Their
  inventory is code-derived, and synthetic fixtures do not certify every
  upstream variant.

## 8. Review decisions before Step 2

1. Accept this operation/capability boundary and the documented measurement
   limits; keep unsupported operations explicit.
2. Approve an isolated Time4o outgoing-validator compatibility rule while
   retaining exact raw validators elsewhere.
3. Keep LiveRes's class-change optimization until server-cost measurements
   justify changing it.
4. Arrange an isolated PHP/MySQL fixture environment before the PHP
   implementation step; browser verification remains an explicit later gate.
5. Continue only after this step is reviewed, accepted, and committed.
