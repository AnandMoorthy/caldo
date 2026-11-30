/**
 * Lightweight node test runner for Daily Briefing aggregator.
 * Run: node src/utils/dailyBriefing.test.js
 */
import { buildDailyBriefing, plainTextFromHtml } from "./dailyBriefing.js";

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

{
  const text = plainTextFromHtml("<p>Hello <strong>world</strong></p>", 80);
  assert(text === "Hello world", `plainTextFromHtml strips tags (got "${text}")`);
}

{
  const long = plainTextFromHtml("<p>" + "a".repeat(200) + "</p>", 50);
  assert(long.endsWith("…"), "plainTextFromHtml truncates with ellipsis");
  assert(long.length <= 51, "truncated length bounded");
}

{
  const briefing = buildDailyBriefing({
    dateKey: "2026-11-30",
    todayTasks: [
      { id: "1", title: "Ship briefing", done: false, priority: "high" },
      { id: "2", title: "Done already", done: true },
      { id: "day_note", dayNote: "ignore me" },
    ],
    dayNoteContent: "<p>Morning plan</p>",
    journalToday: {
      id: "j1",
      dateKey: "2026-11-30",
      mood: "calm",
      energyLevel: 4,
      content: "Feeling focused",
    },
    notes: [
      {
        id: "n1",
        title: "Pinned idea",
        content: "<p>Keep this</p>",
        pinned: true,
        archived: false,
        updatedAt: "2026-11-29T10:00:00.000Z",
      },
      {
        id: "n2",
        title: "Archived",
        content: "nope",
        pinned: false,
        archived: true,
        updatedAt: "2026-11-30T10:00:00.000Z",
      },
      {
        id: "n3",
        title: "Recent",
        content: "<p>Later note</p>",
        pinned: false,
        archived: false,
        updatedAt: "2026-11-30T12:00:00.000Z",
      },
    ],
    moments: [
      {
        id: "m1",
        content: "Coffee walk",
        mood: "happy",
        createdAt: "2026-11-30T08:00:00.000Z",
      },
      {
        id: "m2",
        content: "Yesterday",
        mood: "tired",
        createdAt: "2026-11-29T08:00:00.000Z",
      },
    ],
    habits: [
      { id: "h1", history: { "2026-11-30": true } },
      { id: "h2", history: {} },
    ],
    streak: { current: 3, longest: 10 },
  });

  assert(briefing.dateKey === "2026-11-30", "dateKey preserved");
  assert(briefing.tasks.total === 2, "day_note synthetic task excluded");
  assert(briefing.tasks.done === 1, "done count");
  assert(briefing.tasks.remaining === 1, "remaining count");
  assert(briefing.tasks.incomplete[0].id === "1", "incomplete list");
  assert(briefing.dayNote.hasContent === true, "day note present");
  assert(briefing.dayNote.preview.includes("Morning plan"), "day note preview");
  assert(briefing.journal?.mood === "calm", "journal mood");
  assert(briefing.journal?.energyLevel === 4, "journal energy");
  assert(briefing.notes.length === 2, "archived notes excluded");
  assert(briefing.notes[0].id === "n1", "pinned notes first");
  assert(briefing.moments.length === 1, "only today's moments");
  assert(briefing.moments[0].id === "m1", "today moment kept");
  assert(briefing.habits.done === 1 && briefing.habits.total === 2, "habits summary");
  assert(briefing.streak.current === 3, "streak current");
}

{
  const empty = buildDailyBriefing({ dateKey: "2026-11-30" });
  assert(empty.tasks.total === 0, "empty tasks");
  assert(empty.dayNote.hasContent === false, "empty day note");
  assert(empty.journal === null, "no journal");
  assert(empty.notes.length === 0, "no notes");
  assert(empty.moments.length === 0, "no moments");
}

console.log(`dailyBriefing tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
