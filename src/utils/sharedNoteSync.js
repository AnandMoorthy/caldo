import { itemUpdatedAtMs } from "./syncMerge.js";

/** Keep the note whose updatedAt is newer. The newer record's fields win. */
export function preferNewerNote(current, incoming) {
  if (!current) return incoming || null;
  if (!incoming) return current;
  if (itemUpdatedAtMs(incoming) >= itemUpdatedAtMs(current)) return { ...current, ...incoming };
  return { ...incoming, ...current };
}

/**
 * A shared edit lives on publicSnippets. Adopt it when the text differs and
 * the public copy is at least as new as the owner's private copy.
 */
export function publicEditShouldReplace(privateNote, publicNote) {
  if (!privateNote || !publicNote) return false;
  const sameTitle = String(privateNote.title || "") === String(publicNote.title || "");
  const sameBody = String(privateNote.content || "") === String(publicNote.content || "");
  if (sameTitle && sameBody) return false;
  const publicMs = itemUpdatedAtMs(publicNote);
  if (!publicMs) return false;
  return publicMs >= itemUpdatedAtMs(privateNote);
}

/** Fold shared edits into the owner's note list. `changed` is false when nothing was adopted. */
export function foldPublicEdits(notes, publicEdits) {
  const list = Array.isArray(notes) ? notes : [];
  const edits = Array.isArray(publicEdits) ? publicEdits : [];
  const bySnippetId = new Map();
  for (const edit of edits) {
    const snippetId = edit?.snippetId;
    if (!snippetId) continue;
    bySnippetId.set(String(snippetId), edit);
  }

  let changed = false;
  const adopted = [];
  const items = list.map((item) => {
    if (!item?.id) return item;
    const pub = bySnippetId.get(String(item.id));
    if (!pub || !publicEditShouldReplace(item, pub)) return item;
    changed = true;
    const next = {
      ...item,
      title: pub.title || item.title || "Untitled note",
      content: String(pub.content || ""),
      updatedAt: pub.updatedAt || item.updatedAt,
      isPublic: true,
      publicSlug: item.publicSlug || pub.publicSlug || null,
      allowWrite: typeof item.allowWrite === "boolean" ? item.allowWrite : !!pub.allowWrite,
      editToken: item.editToken || pub.editToken || null,
    };
    adopted.push(next);
    return next;
  });

  return { changed, items: changed ? items : list, adopted };
}
