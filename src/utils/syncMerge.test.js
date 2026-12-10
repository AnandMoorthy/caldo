/**
 * Lightweight node test runner for sync merge (no test framework dependency).
 * Run: node src/utils/syncMerge.test.js
 */
import {
  mergeDayTasksFromCloud,
  mergeTasksMaps,
  mergeHabbits,
  mergeItemsById,
  localItemsNeedingUpload,
  itemUpdatedAtMs,
} from "./syncMerge.js";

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

function sameIds(list, expected) {
  const ids = (list || []).map((t) => t.id).sort();
  const exp = [...expected].sort();
  return ids.length === exp.length && ids.every((id, i) => id === exp[i]);
}

// --- Deleted task on cloud must not resurrect from local ---
{
  const local = {
    "2026-03-10": [
      { id: "keep", title: "Keep me" },
      { id: "gone", title: "Deleted elsewhere" },
    ],
  };
  const cloud = {
    "2026-03-10": [{ id: "keep", title: "Keep me", done: true }],
  };
  const merged = mergeTasksMaps(local, cloud, {
    authoritativeMonthKeys: new Set(["2026-03"]),
  });
  assert(sameIds(merged["2026-03-10"], ["keep"]), "prunes local-only deleted task");
  assert(merged["2026-03-10"][0].done === true, "prefers cloud fields on conflict");
}

// --- Empty cloud day in authoritative month clears local tasks ---
{
  const local = {
    "2026-03-11": [{ id: "orphan", title: "Should go" }],
    "2026-02-01": [{ id: "other-month", title: "Stay until that month loads" }],
  };
  const cloud = {}; // fetch returned no tasks for March
  const merged = mergeTasksMaps(local, cloud, {
    authoritativeMonthKeys: new Set(["2026-03"]),
  });
  assert(!merged["2026-03-11"], "clears day when cloud has no tasks for that month");
  assert(sameIds(merged["2026-02-01"], ["other-month"]), "leaves non-authoritative months alone");
}

// --- Recurring instances and pending uploads survive prune ---
{
  const local = {
    "2026-03-12": [
      { id: "rec-1", title: "Recurring", isRecurringInstance: true },
      { id: "pending-1", title: "Offline create" },
      { id: "stale", title: "Stale" },
      { id: "day_note", dayNote: "note" },
    ],
  };
  const cloud = { "2026-03-12": [] };
  const merged = mergeTasksMaps(local, cloud, {
    authoritativeMonthKeys: ["2026-03"],
    pendingLocalIds: new Set(["pending-1"]),
  });
  assert(
    sameIds(merged["2026-03-12"], ["rec-1", "pending-1"]),
    "keeps recurring + pending; drops stale task and deleted day note"
  );
}

// --- Non-authoritative merge still unions (offline / legacy path) ---
{
  const local = [{ id: "a" }, { id: "b" }];
  const cloud = [{ id: "b", done: true }, { id: "c" }];
  const merged = mergeDayTasksFromCloud(local, cloud, { cloudAuthoritative: false });
  assert(sameIds(merged, ["a", "b", "c"]), "legacy union keeps local-only ids");
}

// --- Habits: cloud-authoritative drops deleted habits ---
{
  const local = [
    { id: "h1", title: "Keep", history: { "2026-03-01": true } },
    { id: "h2", title: "Deleted on other device", history: {} },
  ];
  const cloud = [{ id: "h1", title: "Keep", history: { "2026-03-02": true } }];
  const merged = mergeHabbits(local, cloud, { cloudAuthoritative: true });
  assert(sameIds(merged, ["h1"]), "habits prune deleted ids when cloud authoritative");
  assert(
    merged[0].history["2026-03-01"] && merged[0].history["2026-03-02"],
    "habit history still unions for shared ids"
  );
}

// --- Habits: non-authoritative still unions (should not be used after signed-in fetch) ---
{
  const merged = mergeHabbits(
    [{ id: "local-only", title: "Local" }],
    [{ id: "cloud-only", title: "Cloud" }],
    { cloudAuthoritative: false }
  );
  assert(sameIds(merged, ["local-only", "cloud-only"]), "habits union without authoritative flag");
}

// --- Multi-device delete scenario (user report) ---
{
  // Device A deleted task "x" from cloud. Device B still has it locally.
  const deviceBLocal = {
    "2026-03-15": [
      { id: "x", title: "Deleted on phone" },
      { id: "y", title: "Still valid" },
    ],
  };
  const cloudAfterDelete = {
    "2026-03-15": [{ id: "y", title: "Still valid" }],
  };
  const deviceBAfterRefresh = mergeTasksMaps(deviceBLocal, cloudAfterDelete, {
    authoritativeMonthKeys: new Set(["2026-03"]),
  });
  assert(
    sameIds(deviceBAfterRefresh["2026-03-15"], ["y"]),
    "device B refresh drops task deleted on device A"
  );

  // Habits: old union+reupload path would resurrect h-del; authoritative merge does not.
  const habitsLocal = [
    { id: "h-keep", title: "Keep", history: {} },
    { id: "h-del", title: "Deleted elsewhere", history: {} },
  ];
  const habitsCloud = [{ id: "h-keep", title: "Keep", history: {} }];
  const habitsMerged = mergeHabbits(habitsLocal, habitsCloud, { cloudAuthoritative: true });
  assert(sameIds(habitsMerged, ["h-keep"]), "habits refresh does not resurrect cloud deletes");
}

// --- Single-day refresh must not wipe sibling month days (month dots) ---
{
  const keepA = { id: "a1", title: "Day A task", done: false, priority: "high" };
  const keepB = { id: "b1", title: "Day B task", done: true, priority: "low" };
  const local = {
    "2026-03-10": [keepA],
    "2026-03-11": [keepB],
  };
  // Simulates refreshDayFromCloud for March 10 only.
  const cloud = {
    "2026-03-10": [{ id: "a1", title: "Day A task", done: false, priority: "high", updatedAt: { seconds: 1 } }],
  };
  const merged = mergeTasksMaps(local, cloud, {
    authoritativeDateKeys: new Set(["2026-03-10"]),
  });
  assert(sameIds(merged["2026-03-10"], ["a1"]), "refreshed day keeps its cloud tasks");
  assert(sameIds(merged["2026-03-11"], ["b1"]), "sibling day survives single-day refresh");
  assert(merged["2026-03-10"][0] === keepA, "unchanged task keeps object identity");
  assert(merged["2026-03-11"][0] === keepB, "sibling task object unchanged");
  assert(merged === local, "returns same map when nothing meaningful changed");
}

// --- Single-day refresh still prunes deletes on that day ---
{
  const local = {
    "2026-03-10": [
      { id: "keep", title: "Keep" },
      { id: "gone", title: "Deleted on other device" },
    ],
    "2026-03-11": [{ id: "other", title: "Other day" }],
  };
  const cloud = {
    "2026-03-10": [{ id: "keep", title: "Keep", done: true }],
  };
  const merged = mergeTasksMaps(local, cloud, {
    authoritativeDateKeys: new Set(["2026-03-10"]),
  });
  assert(sameIds(merged["2026-03-10"], ["keep"]), "day refresh prunes local-only deletes");
  assert(merged["2026-03-10"][0].done === true, "day refresh applies cloud field updates");
  assert(sameIds(merged["2026-03-11"], ["other"]), "other days untouched");
}

// --- Regression: month-wide authority with one day payload MUST wipe siblings ---
// (documents why refreshDayFromCloud must use authoritativeDateKeys, not month keys)
{
  const local = {
    "2026-03-10": [{ id: "a1", title: "A" }],
    "2026-03-11": [{ id: "b1", title: "B" }],
  };
  const cloud = { "2026-03-10": [{ id: "a1", title: "A" }] };
  const wrong = mergeTasksMaps(local, cloud, {
    authoritativeMonthKeys: new Set(["2026-03"]),
  });
  assert(!wrong["2026-03-11"], "month authority + one-day payload clears siblings (the bug)");
}

// --- Notes/journals/moments: union merge by id keeps local-only ---
{
  const local = [
    { id: "local-1", title: "Offline note", updatedAt: "2026-03-10T12:00:00.000Z" },
    { id: "shared", title: "Local older", updatedAt: "2026-03-01T00:00:00.000Z" },
  ];
  const cloud = [
    { id: "shared", title: "Cloud newer", updatedAt: "2026-03-05T00:00:00.000Z" },
    { id: "cloud-1", title: "Cloud only", updatedAt: "2026-03-06T00:00:00.000Z" },
  ];
  const merged = mergeItemsById(local, cloud);
  assert(sameIds(merged, ["local-1", "shared", "cloud-1"]), "union keeps local-only and cloud-only");
  assert(
    merged.find((i) => i.id === "shared")?.title === "Cloud newer",
    "newer updatedAt wins on conflict"
  );
}

// --- Local newer than cloud is marked for upload ---
{
  const local = [
    { id: "a", updatedAt: "2026-03-10T00:00:00.000Z" },
    { id: "b", updatedAt: "2026-03-01T00:00:00.000Z" },
    { id: "c", updatedAt: "2026-03-02T00:00:00.000Z" },
  ];
  const cloud = [
    { id: "b", updatedAt: "2026-03-05T00:00:00.000Z" },
    { id: "c", updatedAt: "2026-03-02T00:00:00.000Z" },
  ];
  const needing = localItemsNeedingUpload(local, cloud);
  assert(sameIds(needing, ["a"]), "uploads local-only; skips equal or older");
  assert(itemUpdatedAtMs({ updatedAt: { seconds: 1 } }) === 1000, "reads Firestore seconds");
}

console.log(`syncMerge tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
