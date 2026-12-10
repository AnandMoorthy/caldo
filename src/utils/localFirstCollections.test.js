/**
 * Local-first journals/notes/moments merge + upload selection.
 * Run: node src/utils/localFirstCollections.test.js
 */
import { mergeItemsById, localItemsNeedingUpload } from "./syncMerge.js";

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

// Simulate offline creates then sign-in merge/upload
{
  const localNotes = [
    { id: "n-local", title: "Offline note", content: "hello", updatedAt: "2026-03-10T10:00:00.000Z" },
  ];
  const localJournals = [
    {
      id: "2026-03-10",
      dateKey: "2026-03-10",
      title: "Offline journal",
      content: "day",
      updatedAt: "2026-03-10T11:00:00.000Z",
    },
  ];
  const localMoments = [
    { id: "m-local", content: "offline moment", mood: "calm", updatedAt: "2026-03-10T12:00:00.000Z" },
  ];

  const cloudNotes = [
    { id: "n-cloud", title: "Cloud note", content: "hi", updatedAt: "2026-03-09T10:00:00.000Z" },
  ];
  const cloudJournals = [
    {
      id: "2026-03-09",
      dateKey: "2026-03-09",
      title: "Cloud journal",
      content: "prior",
      updatedAt: "2026-03-09T11:00:00.000Z",
    },
  ];
  const cloudMoments = [];

  const mergedNotes = mergeItemsById(localNotes, cloudNotes);
  const mergedJournals = mergeItemsById(localJournals, cloudJournals);
  const mergedMoments = mergeItemsById(localMoments, cloudMoments);

  assert(sameIds(mergedNotes, ["n-local", "n-cloud"]), "notes merge keeps offline + cloud");
  assert(sameIds(mergedJournals, ["2026-03-10", "2026-03-09"]), "journals merge keeps offline + cloud");
  assert(sameIds(mergedMoments, ["m-local"]), "moments merge keeps offline create");

  assert(
    sameIds(localItemsNeedingUpload(mergedNotes, cloudNotes), ["n-local"]),
    "uploads offline note only"
  );
  assert(
    sameIds(localItemsNeedingUpload(mergedJournals, cloudJournals), ["2026-03-10"]),
    "uploads offline journal only"
  );
  assert(
    sameIds(localItemsNeedingUpload(mergedMoments, cloudMoments), ["m-local"]),
    "uploads offline moment"
  );
}

console.log(`localFirstCollections tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
