const test = require("node:test");
const assert = require("node:assert/strict");
const { responses } = require("./fixtures/results-retrieval-baseline.json");

global.window = { LiveResults: { AjaxViewer: class AjaxViewer {} } };
require("../liveresults.time4o.js");

const viewer = new window.LiveResults.AjaxViewer();

function normalize(intermediateTimes, finishTime, showLapTimes = true) {
  const classInfo = {
    className: "Test",
    showLapTimes,
    resultListMode: "Ordered",
    cards: [],
    splitcontrols: []
  };
  const entry = {
    status: { status: "OK" },
    position: 1,
    time: { time: finishTime, behind: 0 },
    intermediateTimes
  };
  return viewer.normalizeEntry(entry, classInfo).splits;
}

function intermediate(time) {
  return { time, behind: 0, position: 1 };
}

test("calculates all laps in numeric counter order, including the final lap", () => {
  const times = [
    38604, 81483, 123855, 164356, 204480, 244984, 285481,
    325986, 366862, 409113, 451675, 493987, 537175, 578615
  ];
  const entries = times.map((time, index) => [`90-${index + 1}`, intermediate(time)]);
  entries.sort(([a], [b]) => a.localeCompare(b, "en"));
  const splits = normalize(Object.fromEntries(entries), 616000);

  for (let i = 0; i < times.length; i++) {
    const previous = i === 0 ? 0 : Math.floor(times[i - 1] / 10);
    assert.equal(splits[100000 + (i + 1) * 1000 + 90], Math.floor(times[i] / 10) - previous);
  }
  assert.equal(splits[999], 3739);
});

test("preserves order for equal counters and leaves missing times empty", () => {
  const splits = normalize({
    "31-2": intermediate(120000),
    "99-1": intermediate(null),
    "42-1": intermediate(40000),
    "31-1": intermediate(80000)
  }, 160000);

  assert.equal(splits[101042], 4000);
  assert.equal(splits[101031], 4000);
  assert.equal(splits[102031], 4000);
  assert.equal(splits[101099], "");
  assert.equal(splits[999], 4000);
});

test("uses counter order even when times are missing or out of order", () => {
  const splits = normalize({
    "90-4": intermediate(100000),
    "90-3": intermediate(null),
    "90-2": intermediate(120000),
    "90-1": intermediate(40000)
  }, 140000);

  assert.equal(splits[101090], 4000);
  assert.equal(splits[102090], 8000);
  assert.equal(splits[103090], "");
  assert.equal(splits[104090], -2000);
  assert.equal(splits[999], 4000);
});

test("does not add lap times when they are disabled", () => {
  const splits = normalize({ "90-1": intermediate(40000) }, 80000, false);
  assert.equal(splits[1090], 4000);
  assert.equal(splits[101090], undefined);
  assert.equal(splits[999], undefined);
});

test("normalizes fixture classes and entries without mutating raw snapshots", () => {
  const classesPayload = structuredClone(responses.time4oClasses.body);
  const entryPayload = structuredClone(responses.time4oEntries.body);
  const originalClasses = structuredClone(classesPayload);
  const originalEntries = structuredClone(entryPayload);
  const classes = viewer.Time4oClassesToLiveres(classesPayload).classes;
  const runner = viewer.Time4oEntryListToLiveres(entryPayload, classes).runners[0];

  assert.equal(runner.class, classes[0].className);
  assert.equal(runner.dbid, entryPayload.data[0].person.id);
  assert.equal(runner.start, 10 * 3600 * 100);
  assert.equal(runner.result, entryPayload.data[0].time.time / 10);
  assert.equal(runner.timeplus, 0);
  assert.equal(runner.status, 0);
  assert.equal(runner.progress, 100);
  assert.deepEqual(classesPayload, originalClasses);
  assert.deepEqual(entryPayload, originalEntries);
});

test("re-normalizes unchanged entries against changed class metadata", () => {
  const classesPayload = structuredClone(responses.time4oClasses.body);
  const entryPayload = structuredClone(responses.time4oEntries.body);
  entryPayload.data[0].start.startTime = "2026-01-01T11:00:00+01:00";
  const originalEntries = structuredClone(entryPayload);
  const beforeClasses = viewer.Time4oClassesToLiveres(classesPayload).classes;
  const before = viewer.Time4oEntryListToLiveres(entryPayload, beforeClasses).runners[0];

  classesPayload.data[0].timingStartTimeSource = "StartList";
  classesPayload.data[0].name = "Fixture Renamed";
  const afterClasses = viewer.Time4oClassesToLiveres(classesPayload).classes;
  const after = viewer.Time4oEntryListToLiveres(entryPayload, afterClasses).runners[0];

  assert.equal(afterClasses[0].id, beforeClasses[0].id);
  assert.equal(before.start, 10 * 3600 * 100);
  assert.equal(after.start, 11 * 3600 * 100);
  assert.equal(before.class, "Fixture Open");
  assert.equal(after.class, "Fixture Renamed");
  assert.deepEqual(entryPayload, originalEntries);
});

test("keeps a finish pending until rank and behind values arrive", () => {
  const classes = viewer.Time4oClassesToLiveres(responses.time4oClasses.body).classes;
  const payload = structuredClone(responses.time4oEntries.body);
  delete payload.data[0].time.behind;
  const pending = viewer.Time4oEntryListToLiveres(payload, classes).runners[0];
  assert.equal(pending.result, -3);

  payload.data[0].time.behind = 0;
  delete payload.data[0].position;
  const unranked = viewer.Time4oEntryListToLiveres(payload, classes).runners[0];
  assert.equal(unranked.result, -3);

  payload.data[0].position = 1;
  const finished = viewer.Time4oEntryListToLiveres(payload, classes).runners[0];
  assert.equal(finished.result, payload.data[0].time.time / 10);
  assert.equal(finished.timeplus, 0);
});

test("preserves relay leg identities when resolving entries through class metadata", () => {
  const rawClass = structuredClone(responses.time4oClasses.body.data[0]);
  rawClass.name = "Fixture Relay";
  rawClass.eventForm = "Relay";
  rawClass.legs = {
    1: { number: 1, intermediateControls: {} },
    2: { number: 2, intermediateControls: {} }
  };
  const classes = viewer.Time4oClassesToLiveres({ data: [rawClass] }).classes;
  const first = structuredClone(responses.time4oEntries.body.data[0]);
  first.raceClassId = rawClass.id + ".1";
  first.leg = { number: 1 };
  const second = structuredClone(first);
  second.person.id = "fixture-second-person";
  second.raceClassId = rawClass.id + ".2";
  second.leg = { number: 2 };
  second.overallStatus = { status: "OK" };
  second.overallResult = { position: 1, time: 2400000, behind: 0 };
  const runners = viewer.Time4oEntryListToLiveres({ data: [first, second] }, classes).runners;

  assert.deepEqual(classes.map(c => c.id), [rawClass.id + ".1", rawClass.id + ".2"]);
  assert.deepEqual(runners.map(r => [r.class, r.leg]), [
    ["Fixture Relay-1", 1],
    ["Fixture Relay-2", 2]
  ]);
  assert.equal(runners[0].result, 120000);
  assert.equal(runners[1].result, 240000);
  assert.equal(runners[1].splits[999], 120000);
});
