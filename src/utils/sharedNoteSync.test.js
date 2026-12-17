/**
 * Run: node src/utils/sharedNoteSync.test.js
 */
import { foldPublicEdits, preferNewerNote, publicEditShouldReplace } from "./sharedNoteSync.js";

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
  const newer = preferNewerNote(
    { id: "a", title: "old", updatedAt: "2026-03-01T00:00:00.000Z" },
    { id: "a", title: "new", updatedAt: "2026-03-02T00:00:00.000Z" }
  );
  assert(newer.title === "new", "newer incoming note wins");
}

{
  const kept = preferNewerNote(
    { id: "a", title: "local", content: "mine", updatedAt: "2026-03-05T00:00:00.000Z" },
    { id: "a", title: "cloud", content: "old", updatedAt: "2026-03-01T00:00:00.000Z" }
  );
  assert(kept.title === "local" && kept.content === "mine", "older incoming note does not replace");
}

{
  const priv = { title: "Note", content: "<p>Hello</p>", updatedAt: "2026-03-01T00:00:00.000Z" };
  const pub = { title: "Note", content: "<p>Hello</p><p>Added</p>", updatedAt: "2026-03-02T00:00:00.000Z" };
  assert(publicEditShouldReplace(priv, pub), "newer shared text replaces the private note");
}

{
  const priv = { title: "Note", content: "<p>Hello</p>", updatedAt: "2026-03-04T00:00:00.000Z" };
  const pub = { title: "Note", content: "<p>Stale</p>", updatedAt: "2026-03-02T00:00:00.000Z" };
  assert(!publicEditShouldReplace(priv, pub), "older shared text does not replace a newer private note");
}

{
  const priv = { title: "Note", content: "<p>Hello</p>", updatedAt: "2026-03-02T00:00:00.000Z" };
  const pub = { title: "Note", content: "<p>Hello</p>", updatedAt: "2026-03-03T00:00:00.000Z" };
  assert(!publicEditShouldReplace(priv, pub), "identical shared text is not applied again");
}

{
  const priv = { title: "Note", content: "<p>Hello</p>", updatedAt: "2026-03-02T00:00:00.000Z" };
  const pub = { title: "Note", content: "<p>Hello</p><p>Added</p>" };
  assert(!publicEditShouldReplace(priv, pub), "shared text without a timestamp is not applied over a saved note");
}

{
  const notes = [
    { id: "mine", title: "Note", content: "<p>Hello</p>", updatedAt: "2026-03-01T00:00:00.000Z", isPublic: true, publicSlug: "abc" },
    { id: "other", title: "Keep", content: "x", updatedAt: "2026-03-01T00:00:00.000Z" },
  ];
  const folded = foldPublicEdits(notes, [
    { snippetId: "mine", title: "Note", content: "<p>Hello</p><p>Added</p>", updatedAt: "2026-03-02T00:00:00.000Z", publicSlug: "abc", allowWrite: true },
  ]);
  assert(folded.changed, "fold reports a change");
  assert(folded.items[0].content.includes("Added"), "fold copies the shared addition");
  assert(folded.items[1].title === "Keep", "unrelated notes stay put");
  assert(folded.adopted.length === 1 && folded.adopted[0].id === "mine", "fold lists the note to write back");
}

{
  const notes = [{ id: "mine", title: "Note", content: "<p>Hello</p>", updatedAt: "2026-03-05T00:00:00.000Z" }];
  const folded = foldPublicEdits(notes, [
    { snippetId: "mine", title: "Note", content: "<p>Old share</p>", updatedAt: "2026-03-01T00:00:00.000Z" },
  ]);
  assert(!folded.changed && folded.items[0].content === "<p>Hello</p>", "fold leaves a newer private note alone");
}

console.log(`shared note sync: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
