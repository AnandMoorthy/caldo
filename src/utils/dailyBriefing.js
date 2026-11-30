import { format, isValid, parseISO } from "date-fns";
import { keyFor } from "./date.js";

/**
 * Deterministic Daily Briefing aggregator (no AI).
 * Assembles today's Caldo surfaces into one DTO for Home.
 */

export function plainTextFromHtml(html, maxLength = 160) {
  const raw = String(html || "");
  const text = raw
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (!maxLength || text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).trim()}…`;
}

function toMillis(value) {
  if (!value) return 0;
  if (typeof value?.toDate === "function") {
    try {
      return value.toDate().getTime() || 0;
    } catch {
      return 0;
    }
  }
  if (value instanceof Date) return value.getTime() || 0;
  if (typeof value === "number") return value;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

function momentDateKey(moment) {
  const created = moment?.createdAt;
  if (typeof created?.toDate === "function") {
    try {
      return keyFor(created.toDate());
    } catch {
      /* fall through */
    }
  }
  if (created instanceof Date && isValid(created)) return keyFor(created);
  if (typeof created === "string") {
    const iso = parseISO(created);
    if (isValid(iso)) return keyFor(iso);
    const asDate = new Date(created);
    if (isValid(asDate)) return keyFor(asDate);
  }
  if (typeof created === "number" && Number.isFinite(created)) {
    const asDate = new Date(created);
    if (isValid(asDate)) return keyFor(asDate);
  }
  return null;
}

function sortNotes(list) {
  return [...list].sort((a, b) => {
    const ap = a?.pinned ? 1 : 0;
    const bp = b?.pinned ? 1 : 0;
    if (bp !== ap) return bp - ap;
    return toMillis(b?.updatedAt) - toMillis(a?.updatedAt);
  });
}

/**
 * @param {object} input
 * @param {string} [input.dateKey] YYYY-MM-DD (defaults to today local)
 * @param {Array} [input.todayTasks]
 * @param {string} [input.dayNoteContent]
 * @param {object|null} [input.journalToday]
 * @param {Array} [input.notes] freeform Notes (snippets)
 * @param {Array} [input.moments]
 * @param {Array} [input.habits]
 * @param {object|null} [input.streak]
 * @param {number} [input.notesLimit]
 * @param {number} [input.momentsLimit]
 */
export function buildDailyBriefing({
  dateKey,
  todayTasks = [],
  dayNoteContent = "",
  journalToday = null,
  notes = [],
  moments = [],
  habits = [],
  streak = null,
  notesLimit = 5,
  momentsLimit = 3,
} = {}) {
  const resolvedKey = dateKey || keyFor(new Date());
  const tasks = (Array.isArray(todayTasks) ? todayTasks : []).filter(
    (t) => t && t.id !== "day_note"
  );
  const incompleteTasks = tasks.filter((t) => !t.done);
  const doneTasks = tasks.filter((t) => !!t.done);

  const noteBody = String(dayNoteContent || "").trim();
  const dayNote = {
    dateKey: resolvedKey,
    hasContent: noteBody.length > 0,
    preview: noteBody ? plainTextFromHtml(noteBody, 180) : "",
  };

  const journal = journalToday
    ? {
        id: journalToday.id || null,
        dateKey: journalToday.dateKey || resolvedKey,
        mood: journalToday.mood || null,
        energyLevel: journalToday.energyLevel ?? null,
        hasContent: String(journalToday.content || "").trim().length > 0,
        preview: plainTextFromHtml(journalToday.content || "", 140),
        title: journalToday.title || null,
      }
    : null;

  const usableNotes = (Array.isArray(notes) ? notes : []).filter(
    (n) => n && !n.archived && (n.title != null || n.content != null) && !n.dateKey
  );
  const highlightedNotes = sortNotes(usableNotes)
    .slice(0, Math.max(0, notesLimit))
    .map((n) => ({
      id: n.id,
      title: (n.title || "Untitled note").trim() || "Untitled note",
      pinned: !!n.pinned,
      preview: plainTextFromHtml(n.content || "", 120),
      updatedAt: n.updatedAt || null,
    }));

  const todayMoments = (Array.isArray(moments) ? moments : [])
    .filter((m) => m && momentDateKey(m) === resolvedKey)
    .sort((a, b) => toMillis(b?.createdAt) - toMillis(a?.createdAt))
    .slice(0, Math.max(0, momentsLimit))
    .map((m) => ({
      id: m.id,
      mood: m.mood || null,
      category: m.category || null,
      preview: plainTextFromHtml(m.content || "", 100),
      createdAt: m.createdAt || null,
    }));

  const habitsList = Array.isArray(habits) ? habits : [];
  const habitsDone = habitsList.filter((h) => !!h?.history?.[resolvedKey]).length;

  return {
    dateKey: resolvedKey,
    label: (() => {
      try {
        const [y, m, d] = resolvedKey.split("-").map(Number);
        return format(new Date(y, m - 1, d), "EEEE, MMMM d");
      } catch {
        return resolvedKey;
      }
    })(),
    tasks: {
      total: tasks.length,
      done: doneTasks.length,
      remaining: incompleteTasks.length,
      incomplete: incompleteTasks,
    },
    dayNote,
    journal,
    notes: highlightedNotes,
    moments: todayMoments,
    habits: {
      total: habitsList.length,
      done: habitsDone,
    },
    streak: {
      current: Number(streak?.current) || 0,
      longest: Number(streak?.longest) || 0,
    },
  };
}
