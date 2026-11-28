const test = require("node:test");
const assert = require("node:assert/strict");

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
