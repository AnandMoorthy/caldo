import React, { useMemo, useState } from "react";
import { BookOpenText, CheckSquare, Search, Sparkles, StickyNote, X } from "lucide-react";
import { format, parseISO } from "date-fns";
import { listTasksForWall, stripPreviewText, wallPinId } from "../utils/wallPins";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "note", label: "Notes" },
  { id: "moment", label: "Moments" },
  { id: "task", label: "Tasks" },
  { id: "journal", label: "Journal" },
];

function formatDay(dateKey) {
  try {
    return format(parseISO(dateKey), "MMM d");
  } catch {
    return dateKey || "";
  }
}

function rowIcon(type) {
  if (type === "note") return StickyNote;
  if (type === "moment") return Sparkles;
  if (type === "journal") return BookOpenText;
  return CheckSquare;
}

export default function WallPinPicker({
  open,
  onClose,
  notes = [],
  moments = [],
  journals = [],
  tasksMap = {},
  pinnedIds = [],
  onTogglePin,
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const pinned = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const rows = useMemo(() => {
    const items = [];
    for (const note of Array.isArray(notes) ? notes : []) {
      if (!note?.id || note.archived) continue;
      items.push({
        itemType: "note",
        item: note,
        title: note.title || "Untitled note",
        preview: stripPreviewText(note.content),
        meta: "Note",
      });
    }
    for (const moment of Array.isArray(moments) ? moments : []) {
      if (!moment?.id) continue;
      items.push({
        itemType: "moment",
        item: moment,
        title: stripPreviewText(moment.content) || "Moment",
        preview: stripPreviewText(moment.content),
        meta: moment.mood || "Moment",
      });
    }
    for (const task of listTasksForWall(tasksMap)) {
      items.push({
        itemType: "task",
        item: task,
        title: task.title || "Untitled",
        preview: stripPreviewText(task.notes),
        meta: task.dateKey ? `Task · ${formatDay(task.dateKey)}` : "Task",
      });
    }
    for (const journal of Array.isArray(journals) ? journals : []) {
      if (!journal?.id) continue;
      items.push({
        itemType: "journal",
        item: journal,
        title: journal.title || "Journal Entry",
        preview: stripPreviewText(journal.content),
        meta: journal.dateKey ? `Journal · ${formatDay(journal.dateKey)}` : "Journal",
      });
    }
    const q = query.trim().toLowerCase();
    return items.filter((row) => {
      if (filter !== "all" && row.itemType !== filter) return false;
      if (!q) return true;
      return `${row.title} ${row.preview} ${row.meta}`.toLowerCase().includes(q);
    });
  }, [notes, moments, journals, tasksMap, filter, query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Pin to wall"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Pin to wall</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Choose a note, moment, task, or journal entry</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close pin picker"
          >
            <X size={16} />
          </button>
        </div>

        <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <label className="relative block">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search your items"
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-800 outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </label>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setFilter(option.id)}
                className={`h-8 rounded-full px-3 text-xs font-medium ${
                  filter === option.id
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {rows.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Nothing matches this search. Add a note, moment, task, or journal entry first.
            </p>
          ) : (
            rows.map((row) => {
              const id = wallPinId(row.itemType, row.item.id);
              const isPinned = pinned.has(id);
              const Icon = rowIcon(row.itemType);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onTogglePin && onTogglePin(row.itemType, row.item)}
                  className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <Icon size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">{row.title}</span>
                    <span className="mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400">
                      {row.preview && row.preview !== row.title ? row.preview : row.meta}
                    </span>
                  </span>
                  <span className={`shrink-0 pt-1 text-xs font-semibold ${isPinned ? "text-violet-600 dark:text-violet-300" : "text-indigo-600 dark:text-indigo-400"}`}>
                    {isPinned ? "On wall" : "Pin"}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
