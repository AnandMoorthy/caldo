/**
 * Wall pin helpers: identity, preview, prune, reorder, and cloud reconcile.
 * Run: node src/utils/wallPins.test.js
 */
import {
  buildWallPin,
  findWallPin,
  moveWallPin,
  reorderWallPin,
  normalizeWallPins,
  pruneWallPins,
  reconcileWallPins,
  resolveWallPin,
  wallPinId,
  wallPinsNeedingUpload,
  setWallPinColor,
  wallNoteColor,
} from "./wallPins.js";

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

const note = { id: "n1", title: "Packing", content: "<p>Bring the charger</p>" };
const moment = { id: "m1", content: "Walked by the river", mood: "calm" };
const journal = { id: "2026-12-22", dateKey: "2026-12-22", title: "Tuesday", content: "Quiet day" };
const task = { id: "t1", title: "Call mom", notes: "After lunch", dateKey: "2026-12-22", due: "2026-12-22", done: false };

{
  const pin = buildWallPin("note", note, { order: 1, now: "2026-12-22T10:00:00.000Z" });
  assert(pin.id === "note:n1", "note pin id is stable");
  assert(pin.previewTitle === "Packing", "note pin stores the title");
  assert(pin.previewText === "Bring the charger", "note pin strips markup from the preview");
  assert(pin.color === "", "a new pin starts with the type color");
  assert(wallNoteColor(pin).id === "lemon", "a note uses lemon paper until a color is chosen");
  assert(wallPinId("task", "t1") === "task:t1", "task pin id includes the type");
}

{
  const pins = normalizeWallPins([
    buildWallPin("note", note, { order: 2 }),
    buildWallPin("note", note, { order: 1 }),
    { itemType: "habit", itemId: "h1" },
  ]);
  assert(pins.length === 1, "duplicate and unknown pins are dropped");
}

{
  const pins = [
    buildWallPin("note", note, { order: 1 }),
    buildWallPin("moment", moment, { order: 2 }),
    buildWallPin("task", task, { order: 3 }),
    buildWallPin("journal", journal, { order: 4 }),
  ];
  const sources = {
    notes: [note],
    moments: [moment],
    journals: [journal],
    tasksMap: { "2026-12-22": [task] },
  };
  assert(resolveWallPin(pins[0], sources).title === "Packing", "note pin resolves the live note");
  assert(resolveWallPin(pins[2], sources).done === false, "task pin resolves completion");
  assert(findWallPin(pins, "journal", journal.id)?.itemType === "journal", "journal pin can be found");

  const pruned = pruneWallPins(pins, { ...sources, notes: [] });
  assert(pruned.removed.length === 1 && pruned.removed[0].itemType === "note", "deleted note removes its pin");
  assert(pruned.kept.length === 3, "other pins stay when one original is gone");
}

{
  const pin = buildWallPin("task", task, { order: 1 });
  const unresolved = resolveWallPin(pin, {
    tasksMap: {},
    requireLoadedTaskMonths: true,
    loadedMonthKeys: new Set(["2026-11"]),
  });
  assert(unresolved.missing === false, "task pin stays while its month is not loaded");
  const missing = resolveWallPin(pin, {
    tasksMap: {},
    requireLoadedTaskMonths: true,
    loadedMonthKeys: new Set(["2026-12"]),
  });
  assert(missing.missing === true, "task pin is missing after its month loads without the task");
}

{
  const pins = [
    buildWallPin("note", note, { order: 1 }),
    buildWallPin("moment", moment, { order: 2 }),
    buildWallPin("journal", journal, { order: 3 }),
  ];
  const moved = moveWallPin(pins, "moment:m1", -1);
  assert(moved[0].id === "moment:m1" && moved[1].id === "note:n1", "moving a pin earlier swaps order");
}

{
  const pins = [
    buildWallPin("note", note, { order: 1 }),
    buildWallPin("moment", moment, { order: 2 }),
    buildWallPin("journal", journal, { order: 3 }),
  ];
  const moved = reorderWallPin(pins, "note:n1", "journal:2026-12-22");
  assert(
    moved.map((pin) => pin.id).join(",") === "moment:m1,journal:2026-12-22,note:n1",
    "dragging a pin onto a later pin takes that pin's place"
  );
  assert(moved[1].order === 2, "reordered pins get fresh order numbers");
  const unchanged = reorderWallPin(pins, "note:n1", "note:n1");
  assert(unchanged[0].id === "note:n1", "dropping a pin on itself leaves the order alone");
  const adjacent = reorderWallPin(pins, "note:n1", "moment:m1");
  assert(adjacent[0].id === "moment:m1" && adjacent[1].id === "note:n1", "dragging onto the next pin swaps those two pins");
}

{
  const pins = [buildWallPin("note", note, { order: 1 })];
  const colored = setWallPinColor(pins, "note:n1", "sky");
  assert(colored[0].color === "sky", "choosing a paper color stores it on the pin");
  assert(wallNoteColor(colored[0]).paper === "#d4ebfb", "a chosen color replaces the type paper");
  const rejected = normalizeWallPins([{ ...colored[0], color: "neon" }]);
  assert(rejected[0].color === "", "an unknown paper color is dropped");
  const custom = setWallPinColor(colored, "note:n1", "#336699");
  assert(custom[0].color === "#336699", "a custom hex paper color is stored");
  assert(wallNoteColor(custom[0]).paper === "#336699", "a custom hex color becomes the paper");
  assert(wallNoteColor(custom[0]).text === "#fffaf2", "dark custom paper uses light text");
}

{
  const localOnly = buildWallPin("note", note, { order: 1, now: "2026-12-22T12:00:00.000Z" });
  const remote = buildWallPin("moment", moment, { order: 1, now: "2026-12-21T12:00:00.000Z" });
  const deletedElsewhere = buildWallPin("journal", journal, { order: 2, now: "2026-12-20T12:00:00.000Z" });
  const merged = reconcileWallPins([localOnly, deletedElsewhere], [remote], [deletedElsewhere.id, remote.id]);
  assert(merged.some((pin) => pin.id === localOnly.id), "offline pin survives cloud reconcile");
  assert(merged.some((pin) => pin.id === remote.id), "cloud pin is kept");
  assert(!merged.some((pin) => pin.id === deletedElsewhere.id), "pin deleted on another device is dropped");
  assert(wallPinsNeedingUpload(merged, [remote]).some((pin) => pin.id === localOnly.id), "offline pin still needs upload");
}

console.log(`wallPins tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
