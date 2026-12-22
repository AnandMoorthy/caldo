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
import WallPinPicker from "./WallPinPicker.jsx";
import { resolveWallPin, sortWallPins } from "../utils/wallPins";

const MASONRY_BREAKPOINTS = {
  default: 3,
  1100: 2,
  700: 1,
};

const TYPE_META = {
  note: {
    label: "Note",
    icon: StickyNote,
    paper: "wall-paper-note bg-[#fff3b0] text-[#3f3420]",
    pin: "#e11d48",
    tape: "bg-[#f3de8a]/85",
  },
  moment: {
    label: "Moment",
    icon: Sparkles,
    paper: "wall-paper-moment bg-[#ffd0e0] text-[#4a2433]",
    pin: "#db2777",
    tape: "bg-[#f4b7cc]/85",
  },
  task: {
    label: "Task",
    icon: CheckSquare,
    paper: "wall-paper-task bg-[#d7f0dc] text-[#1d3b28]",
    pin: "#059669",
    tape: "bg-[#bfe4c8]/85",
  },
  journal: {
    label: "Journal",
    icon: BookOpenText,
    paper: "wall-paper-journal bg-[#fff6e4] text-[#3d3428]",
    pin: "#0284c7",
    tape: "bg-[#ead9b8]/90",
  },
};

function formatDay(dateKey) {
  try {
    return format(parseISO(dateKey), "EEE, MMM d");
  } catch {
    return dateKey || "";
  }
}

function hashId(id) {
  let hash = 0;
  const value = String(id || "");
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) % 997;
  return hash;
}

function tiltFor(id) {
  const tilts = [-2.2, -1.3, -0.5, 0.7, 1.4, 2.1];
  return tilts[hashId(id) % tilts.length];
}

function dropFor(id) {
  const drops = [0, 10, 4, 16, 8, 2];
  return drops[hashId(`${id}:drop`) % drops.length];
}

function PushPin({ color }) {
  return (
    <span className="wall-pushpin" aria-hidden>
      <span className="wall-pushpin-head" style={{ background: color }} />
      <span className="wall-pushpin-needle" />
    </span>
  );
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
    <main className="wall-board relative flex min-h-full w-full flex-col px-4 pb-[calc(var(--content-pb)+1.25rem)] pt-4 sm:px-8 sm:pb-8 sm:pt-5">
      <div className="wall-pin-holes pointer-events-none absolute inset-5 z-0" aria-hidden />

      <div className="relative z-10 mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#5c4328] dark:text-[#e7d3b0]">
            {cards.length === 1 ? "1 pin" : `${cards.length} pins`}
          </p>
          <h1 className="mt-1 font-serif text-4xl font-semibold tracking-tight text-[#3b2918] dark:text-[#f6ead4] sm:text-5xl">
            Wall
          </h1>
          <p className="mt-1 max-w-sm text-sm text-[#5c4328] dark:text-[#f3e2c4]">
            Notes, moments, tasks, and journal pages stay pinned here. The originals stay where they are.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-[#3b2918] px-4 text-sm font-semibold text-[#fff6e4] shadow-[0_8px_18px_rgba(40,24,8,0.28)] hover:bg-[#2c1d10] touch-manipulation dark:bg-[#f3e2c4] dark:text-[#3b2918] dark:hover:bg-white"
        >
          <Pin size={15} />
          Pin to wall
        </button>
      </div>

      {cards.length === 0 ? (
        <div className="relative z-10 mx-auto mt-6 w-full max-w-md">
          <div className="wall-pin-card wall-paper-note relative rotate-[-1.6deg] bg-[#fff3b0] px-6 pb-6 pt-8 text-center text-[#3f3420]">
            <PushPin color="#e11d48" />
            <span className="pointer-events-none absolute left-5 top-4 h-3 w-12 -rotate-6 bg-[#f3de8a]/85" aria-hidden />
            <p className="font-serif text-2xl font-semibold">Nothing pinned yet</p>
            <p className="mt-2 text-sm leading-relaxed text-[#5c4a32]">
              Pin a note, moment, task, or journal entry. It stays on this wall.
            </p>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-full bg-[#3b2918] px-4 text-sm font-semibold text-[#fff6e4]"
            >
              <Pin size={14} />
              Pin the first one
            </button>
          </div>
        </div>
      ) : (
        <Masonry
          breakpointCols={MASONRY_BREAKPOINTS}
          className="relative z-10 -ml-4 flex w-auto sm:-ml-6"
          columnClassName="bg-clip-padding pl-4 sm:pl-6"
        >
          {cards.map((card, index) => {
            const meta = TYPE_META[card.pin.itemType] || TYPE_META.note;
            const Icon = meta.icon;
            const isMoment = card.pin.itemType === "moment";
            const body = isMoment ? card.preview || card.title : card.title;
            return (
              <article
                key={card.pin.id}
                id={`wall-pin-${card.pin.id}`}
                className={`wall-pin-card relative mb-8 px-4 pb-4 pt-7 sm:mb-10 ${meta.paper}`}
                style={{
                  "--wall-tilt": `${tiltFor(card.pin.id)}deg`,
                  marginTop: dropFor(card.pin.id),
                }}
              >
                <PushPin color={meta.pin} />
                <span className={`pointer-events-none absolute left-3 top-3 h-3 w-10 -rotate-6 ${meta.tape}`} aria-hidden />

                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.14em] opacity-70">
                    <Icon size={12} />
                    {meta.label}
                  </span>
                  {card.dateKey ? <span className="truncate text-[11px] opacity-60">{formatDay(card.dateKey)}</span> : null}
                  <div className="wall-pin-tools ml-auto flex items-center">
                    <button
                      type="button"
                      onClick={() => onMovePin && onMovePin(card.pin.id, -1)}
                      disabled={index === 0}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#3b2918] opacity-80 hover:bg-black/5 hover:opacity-100 disabled:opacity-30 sm:h-8 sm:w-8"
                      aria-label="Move earlier"
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMovePin && onMovePin(card.pin.id, 1)}
                      disabled={index === cards.length - 1}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#3b2918] opacity-80 hover:bg-black/5 hover:opacity-100 disabled:opacity-30 sm:h-8 sm:w-8"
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
                  {isMoment ? (
                    <p className={`font-serif text-[1.15rem] leading-relaxed ${card.done ? "opacity-55" : ""}`}>{body}</p>
                  ) : (
                    <>
                      <div className={`font-serif text-xl font-semibold leading-snug ${card.done ? "line-through opacity-55" : ""}`}>
                        {card.title}
                      </div>
                      {card.preview && card.preview !== card.title ? (
                        <p className="mt-2 line-clamp-5 text-sm leading-relaxed opacity-80">{card.preview}</p>
                      ) : null}
                    </>
                  )}
                </button>

                <div className="mt-4 flex items-center gap-2">
                  {card.pin.itemType === "task" && card.item ? (
                    <button
                      type="button"
                      onClick={() => onToggleTask && onToggleTask(card.item)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full px-2 text-xs font-semibold hover:bg-black/5 sm:h-8"
                    >
                      <span className={`inline-flex h-4 w-4 items-center justify-center rounded-sm border-2 ${card.done ? "border-emerald-800 bg-emerald-800 text-white" : "border-[#1d3b28] bg-white/80"}`}>
                        {card.done ? "✓" : ""}
                      </span>
                      {card.done ? "Done" : "Mark done"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onTogglePin && onTogglePin(card.pin.itemType, card.item || { id: card.pin.itemId, dateKey: card.pin.dateKey })}
                    className="ml-auto inline-flex h-10 items-center rounded-full px-3 text-xs font-semibold text-[#3b2918] opacity-90 hover:bg-black/5 hover:opacity-100 sm:h-8"
                  >
                    Unpin
                  </button>
                </div>
              </article>
            );
          })}
        </Masonry>
      )}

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
