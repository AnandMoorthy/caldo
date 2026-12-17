/**
 * Recurring occurrence deletion.
 * Run: node src/utils/recurrence.test.js
 *
 * Deleting one day must stick after the series is rebuilt: the date is stored
 * on series.exceptions, materialize skips it, a stale day list drops it, and
 * a cloud task row for that occurrence is ignored.
 */
import {
  materializeSeries,
  mergeDayWithRecurring,
  occurrenceDateKeyForTask,
  omitExcludedRecurringTasks,
  unionSeriesExceptions,
  withOccurrenceException,
} from "./recurrence.js";

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed += 1;
    return;
  }
  failed += 1;
  console.error("FAIL:", message);
}

const series = {
  id: "rec_1",
  title: "Standup",
  notes: "",
  priority: "medium",
  startDateKey: "2026-12-15",
  recurrence: { frequency: "daily", interval: 1, ends: { type: "never" } },
  exceptions: [],
  overrides: {},
};

const rangeStart = new Date(2026, 11, 15);
const rangeEnd = new Date(2026, 11, 18);

const before = materializeSeries([series], rangeStart, rangeEnd);
assert(before["2026-12-17"]?.[0]?.id === "rec_1:2026-12-17", "materializes the occurrence before it is deleted");
assert(before["2026-12-16"] && before["2026-12-18"], "materializes neighboring days");

const excluded = withOccurrenceException(series, "2026-12-17");
assert(excluded.exceptions.includes("2026-12-17"), "records the deleted day on the series");
assert(excluded !== series && series.exceptions.length === 0, "does not mutate the original series");
const again = withOccurrenceException(excluded, "2026-12-17");
assert(
  again.exceptions.filter((day) => day === "2026-12-17").length === 1,
  "recording the same day twice does not duplicate it"
);

const after = materializeSeries([excluded], rangeStart, rangeEnd);
assert(!after["2026-12-17"], "a refresh does not rebuild the deleted day");
assert(after["2026-12-16"]?.[0]?.title === "Standup", "keeps the previous day");
assert(after["2026-12-18"]?.[0]?.title === "Standup", "keeps the next day");

const staleDay = [
  {
    id: "rec_1:2026-12-17",
    title: "Standup",
    isRecurringInstance: true,
    seriesId: "rec_1",
    due: "2026-12-17",
    done: false,
  },
  { id: "one-off", title: "Buy milk", due: "2026-12-17" },
  { id: "rec_2:2026-12-17", title: "Other series", isRecurringInstance: true, seriesId: "rec_2" },
];
const reconciled = mergeDayWithRecurring(staleDay, after["2026-12-17"] || [], ["rec_1"]);
const reconciledIds = reconciled.map((task) => task.id);
assert(!reconciledIds.includes("rec_1:2026-12-17"), "drops the deleted instance still sitting on the day");
assert(reconciledIds.includes("one-off"), "keeps a one-off task on that day");
assert(reconciledIds.includes("rec_2:2026-12-17"), "keeps an occurrence from a series that was not deleted");

const live = before["2026-12-16"][0];
const withDone = mergeDayWithRecurring(
  [{ ...live, done: true, title: "Old title" }],
  before["2026-12-16"],
  ["rec_1"]
);
assert(withDone.length === 1 && withDone[0].done === true, "keeps completion on a day that still occurs");
assert(withDone[0].title === "Standup", "refreshes the title from the series");

const cloud = omitExcludedRecurringTasks(
  {
    "2026-12-17": [
      {
        id: "rec_1:2026-12-17",
        isRecurringInstance: true,
        seriesId: "rec_1",
        due: "2026-12-17",
        occurrenceDateKey: "2026-12-17",
      },
      { id: "keep", title: "Other" },
    ],
  },
  [excluded]
);
assert(
  cloud["2026-12-17"].map((task) => task.id).join() === "keep",
  "a cloud refresh does not restore the excluded occurrence"
);
assert(Array.isArray(cloud["2026-12-17"]), "keeps the day key when other tasks remain");

assert(
  occurrenceDateKeyForTask({ occurrenceDateKey: "2026-12-17", due: "nope" }) === "2026-12-17",
  "prefers the occurrence date"
);
assert(
  occurrenceDateKeyForTask({ due: "2026-12-17T00:00:00.000Z" }) === "2026-12-17",
  "reads a date prefix from due"
);

const cloudSeries = [{ ...series, title: "Standup from cloud" }];
const merged = unionSeriesExceptions([excluded], cloudSeries);
assert(merged[0].exceptions.includes("2026-12-17"), "keeps a local deletion the cloud copy has not stored yet");
assert(merged[0].title === "Standup from cloud", "still uses the cloud series fields");
assert(unionSeriesExceptions([excluded], [excluded])[0] === excluded, "reuses the cloud series when exceptions already match");

console.log(`recurrence tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
