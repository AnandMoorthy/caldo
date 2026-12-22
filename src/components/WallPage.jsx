import React, { useMemo, useState } from "react";
import Masonry from "react-masonry-css";
import { format, parseISO } from "date-fns";
import {
  BookOpenText,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Pin,
  Sparkles,
  StickyNote,
} from "lucide-react";
import PageSectionHeader from "./PageSectionHeader.jsx";
import WallPinPicker from "./WallPinPicker.jsx";
import { resolveWallPin, sortWallPins } from "../utils/wallPins";

const MASONRY_BREAKPOINTS = {
  default: 3,
  1024: 2,
  640: 1,
};

const TYPE_META = {
  note: { label: "Note", icon: StickyNote, chip: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300" },
  moment: { label: "Moment", icon: Sparkles, chip: "bg-pink-50 text-pink-700 dark:bg-pink-950/40 dark:text-pink-300" },
  task: { label: "Task", icon: CheckSquare, chip: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" },
  journal: { label: "Journal", icon: BookOpenText, chip: "bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-300" },
};

function formatDay(dateKey) {
  try {
    return format(parseISO(dateKey), "EEE, MMM d");
  } catch {
    return dateKey || "";
  }
}

export default function WallPage({
  pins = [],
  notes = [],
  moments = [],
  journals = [],
  tasksMap = {},
  loadedMonthKeys = null,
  requireLoadedTaskMonths = false,
  onTogglePin,
  onMovePin,
  onOpenPin,
  onToggleTask,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const sorted = useMemo(() => sortWallPins(pins), [pins]);
  const cards = useMemo(
    () =>
      sorted
        .map((pin) =>
          resolveWallPin(pin, {
            notes,
            moments,
            journals,
            tasksMap,
            loadedMonthKeys,
            requireLoadedTaskMonths,
          })
        )
        .filter((card) => card && !card.missing),
    [sorted, notes, moments, journals, tasksMap, loadedMonthKeys, requireLoadedTaskMonths]
  );

  return (
    <main className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="rounded-2xl border border-transparent bg-white p-4 shadow dark:border-slate-800 dark:bg-slate-900">
        <PageSectionHeader
          eyebrow={cards.length === 1 ? "1 pin" : `${cards.length} pins`}
          title="Wall"
          actions={
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs text-white hover:bg-indigo-500 touch-manipulation"
            >
              <Pin size={14} />
              <span>Pin to wall</span>
            </button>
          }
        />

        {cards.length === 0 ? (
          <div className="rounded-xl bg-slate-50 px-4 py-10 text-center dark:bg-slate-950/40">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Your wall is empty</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
              Pin a note, moment, task, or journal entry to keep it in view. The original stays where it is.
            </p>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
            >
              <Pin size={14} />
              Pin to wall
            </button>
          </div>
        ) : (
          <Masonry breakpointCols={MASONRY_BREAKPOINTS} className="-ml-3 flex w-auto sm:-ml-4" columnClassName="bg-clip-padding pl-3 sm:pl-4">
            {cards.map((card, index) => {
              const meta = TYPE_META[card.pin.itemType] || TYPE_META.note;
              const Icon = meta.icon;
              return (
                <article
                  key={card.pin.id}
                  id={`wall-pin-${card.pin.id}`}
                  className="mb-3 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-950/40 sm:mb-4 sm:p-4"
                >
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.chip}`}>
                      <Icon size={12} />
                      {meta.label}
                    </span>
                    {card.dateKey ? (
                      <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">{formatDay(card.dateKey)}</span>
                    ) : null}
                    <div className="ml-auto flex items-center">
                      <button
                        type="button"
                        onClick={() => onMovePin && onMovePin(card.pin.id, -1)}
                        disabled={index === 0}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800 sm:h-8 sm:w-8"
                        aria-label="Move earlier"
                      >
                        <ChevronLeft size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMovePin && onMovePin(card.pin.id, 1)}
                        disabled={index === cards.length - 1}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800 sm:h-8 sm:w-8"
                        aria-label="Move later"
                      >
                        <ChevronRight size={15} />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenPin && onOpenPin(card)}
                    className="mt-3 block w-full text-left"
                  >
                    <div className={`text-sm font-semibold text-slate-900 dark:text-slate-100 ${card.done ? "line-through opacity-60" : ""}`}>
                      {card.title}
                    </div>
                    {card.preview && card.preview !== card.title ? (
                      <p className="mt-1 line-clamp-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{card.preview}</p>
                    ) : null}
                  </button>

                  <div className="mt-3 flex items-center gap-2">
                    {card.pin.itemType === "task" && card.item ? (
                      <button
                        type="button"
                        onClick={() => onToggleTask && onToggleTask(card.item)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 sm:h-8"
                      >
                        <span className={`inline-flex h-4 w-4 items-center justify-center rounded border ${card.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 dark:border-slate-600"}`}>
                          {card.done ? "✓" : ""}
                        </span>
                        {card.done ? "Done" : "Mark done"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onTogglePin && onTogglePin(card.pin.itemType, card.item || { id: card.pin.itemId, dateKey: card.pin.dateKey })}
                      className="ml-auto inline-flex h-10 items-center rounded-lg px-3 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100 sm:h-8"
                    >
                      Unpin
                    </button>
                  </div>
                </article>
              );
            })}
          </Masonry>
        )}
      </div>

      <WallPinPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        notes={notes}
        moments={moments}
        journals={journals}
        tasksMap={tasksMap}
        pinnedIds={sorted.map((pin) => pin.id)}
        onTogglePin={onTogglePin}
      />
    </main>
  );
}
