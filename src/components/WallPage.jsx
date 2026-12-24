import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import Masonry from "react-masonry-css";
import { format, parseISO } from "date-fns";
import {
  BookOpenText,
  Check,
  CheckSquare,
  Palette,
  Pin,
  PinOff,
  Plus,
  Sparkles,
  StickyNote,
} from "lucide-react";
import WallPinPicker from "./WallPinPicker.jsx";
import { resolveWallPin, sortWallPins, WALL_NOTE_COLORS, wallNoteColor } from "../utils/wallPins";

const MASONRY_BREAKPOINTS = {
  default: 4,
  1280: 3,
  900: 2,
  640: 1,
};

const TYPE_META = {
  note: { label: "Note", icon: StickyNote, paper: "wall-paper-note" },
  moment: { label: "Moment", icon: Sparkles, paper: "wall-paper-moment" },
  task: { label: "Task", icon: CheckSquare, paper: "wall-paper-task" },
  journal: { label: "Journal", icon: BookOpenText, paper: "wall-paper-journal" },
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

function liftWallGhost(drag, pinId, x, y) {
  const card = document.getElementById(`wall-pin-${pinId}`);
  if (!card || drag.ghost) return;
  const rect = card.getBoundingClientRect();
  const ghost = card.cloneNode(true);
  ghost.removeAttribute("id");
  ghost.removeAttribute("data-wall-pin");
  ghost.classList.add("wall-pin-ghost");
  ghost.classList.remove("wall-pin-dragging", "wall-pin-drop");
  ghost.style.position = "fixed";
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  ghost.style.width = `${rect.width}px`;
  ghost.style.zIndex = "90";
  document.body.appendChild(ghost);
  drag.ghost = ghost;
  drag.ghostDx = x - rect.left;
  drag.ghostDy = y - rect.top;
}

function moveWallGhost(drag, x, y) {
  if (!drag?.ghost) return;
  drag.ghost.style.left = `${x - drag.ghostDx}px`;
  drag.ghost.style.top = `${y - drag.ghostDy}px`;
}

function PushPin({ color }) {
  return (
    <span className="wall-pushpin" style={{ "--wall-pin-color": color }} aria-hidden>
      <span className="wall-pushpin-needle" />
      <span className="wall-pushpin-head" />
      <span className="wall-pushpin-shine" />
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
  onReorderPin,
  onChangeColor,
  onOpenPin,
  onToggleTask,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [colorPinId, setColorPinId] = useState(null);
  const [draggingId, setDraggingId] = useState(null);
  const [dropId, setDropId] = useState(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const slotRectsRef = useRef(new Map());
  const sorted = useMemo(() => sortWallPins(pins), [pins]);

  function cardIdFromPoint(x, y) {
    const node = document.elementFromPoint(x, y);
    const card = node && node.closest ? node.closest("[data-wall-pin]") : null;
    return card ? card.getAttribute("data-wall-pin") : null;
  }

  function stopDragTracking(drag) {
    if (!drag?.onMove) return;
    window.removeEventListener("pointermove", drag.onMove);
    window.removeEventListener("touchmove", drag.onTouchMove);
    window.removeEventListener("pointerup", drag.onUp);
    window.removeEventListener("pointercancel", drag.onCancel);
  }

  function endDrag(commit) {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.holdTimer) window.clearTimeout(drag.holdTimer);
    stopDragTracking(drag);
    delete document.documentElement.dataset.wallDragging;
    const card = drag?.id ? document.getElementById(`wall-pin-${drag.id}`) : null;
    if (card) card.style.touchAction = "";
    if (drag?.ghost) drag.ghost.remove();
    setDraggingId(null);
    setDropId(null);
    if (drag?.active && drag.moved) suppressClickRef.current = true;
    if (!commit || !drag?.active || !drag.moved || !drag.targetId || drag.targetId === drag.id) return;
    onReorderPin && onReorderPin(drag.id, drag.targetId);
  }

  function onCardPointerDown(event, pinId) {
    if (event.button != null && event.button !== 0) return;
    if (event.target.closest("[data-wall-action]")) return;
    suppressClickRef.current = false;
    const touch = event.pointerType === "touch";
    const drag = {
      id: pinId,
      x: event.clientX,
      y: event.clientY,
      active: false,
      moved: false,
      targetId: null,
      holdTimer: null,
    };
    drag.onMove = (moveEvent) => {
      if (dragRef.current !== drag) return;
      const distance = Math.hypot(moveEvent.clientX - drag.x, moveEvent.clientY - drag.y);
      if (!drag.active) {
        if (touch && distance > 10 && drag.holdTimer) {
          window.clearTimeout(drag.holdTimer);
          drag.holdTimer = null;
          dragRef.current = null;
          stopDragTracking(drag);
        } else if (!touch && distance > 6) {
          drag.active = true;
          drag.moved = true;
          document.documentElement.dataset.wallDragging = "1";
          liftWallGhost(drag, pinId, moveEvent.clientX, moveEvent.clientY);
          setDraggingId(pinId);
        }
        if (!drag.active) return;
      }
      if (distance > 6) drag.moved = true;
      if (moveEvent.cancelable) moveEvent.preventDefault();
      moveWallGhost(drag, moveEvent.clientX, moveEvent.clientY);
      const targetId = cardIdFromPoint(moveEvent.clientX, moveEvent.clientY);
      drag.targetId = targetId && targetId !== drag.id ? targetId : null;
      setDropId(drag.targetId);
    };
    drag.onUp = () => endDrag(true);
    drag.onCancel = () => endDrag(false);
    dragRef.current = drag;
    drag.onTouchMove = (touchEvent) => {
      if (dragRef.current !== drag || !drag.active) return;
      if (touchEvent.cancelable) touchEvent.preventDefault();
    };
    window.addEventListener("pointermove", drag.onMove, { passive: false });
    window.addEventListener("touchmove", drag.onTouchMove, { passive: false });
    window.addEventListener("pointerup", drag.onUp);
    window.addEventListener("pointercancel", drag.onCancel);
    if (touch) {
      drag.holdTimer = window.setTimeout(() => {
        if (dragRef.current !== drag) return;
        drag.active = true;
        document.documentElement.dataset.wallDragging = "1";
        liftWallGhost(drag, pinId, drag.x, drag.y);
        setDraggingId(pinId);
        const card = document.getElementById(`wall-pin-${pinId}`);
        if (card) card.style.touchAction = "none";
      }, 280);
    }
  }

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

  useLayoutEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map();
    document.querySelectorAll("[data-wall-slot]").forEach((slot) => {
      const id = slot.getAttribute("data-wall-slot");
      const rect = slot.getBoundingClientRect();
      next.set(id, rect);
      const prev = slotRectsRef.current.get(id);
      if (!prev || reduceMotion || draggingId) return;
      const dx = prev.left - rect.left;
      const dy = prev.top - rect.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      slot.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }],
        { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
      );
    });
    slotRectsRef.current = next;
  }, [cards, draggingId]);

  return (
    <main className={`wall-board relative flex min-h-full w-full flex-col px-4 pb-[calc(var(--content-pb)+1.25rem)] pt-4 sm:px-8 sm:pb-8 sm:pt-5 ${draggingId ? "wall-board-dragging" : ""}`}>
      <div className="relative z-10 mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500 dark:text-slate-400">
            {cards.length === 1 ? "1 pin" : `${cards.length} pins`}
          </p>
          <h1 className="mt-1 font-serif text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            Wall
          </h1>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Keep a few notes, tasks, and pages in view. The originals stay put.
          </p>
          {cards.length > 1 ? (
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Drag a card to rearrange the wall.</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 touch-manipulation"
        >
          <Pin size={15} />
          Pin to wall
        </button>
      </div>

      {cards.length === 0 ? (
        <div className="relative z-10 mx-auto mt-6 w-full max-w-md">
          <div className="wall-pin-card wall-paper-note relative mx-auto rotate-[-1.6deg] bg-[#fff3b0] px-5 pb-5 pt-7 text-center text-[#3f3420]">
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
          {cards.map((card) => {
            const meta = TYPE_META[card.pin.itemType] || TYPE_META.note;
            const Icon = meta.icon;
            const paper = wallNoteColor(card.pin);
            const isMoment = card.pin.itemType === "moment";
            const body = isMoment ? card.preview || card.title : card.title;
            const colorOpen = colorPinId === card.pin.id;
            return (
              <div key={card.pin.id} data-wall-slot={card.pin.id} className="wall-pin-slot">
              <article
                id={`wall-pin-${card.pin.id}`}
                data-wall-pin={card.pin.id}
                className={`wall-pin-card relative mx-auto mb-6 px-3 pb-3 pt-6 sm:mb-8 ${meta.paper} ${draggingId === card.pin.id ? "wall-pin-dragging" : ""} ${dropId === card.pin.id ? "wall-pin-drop" : ""}`}
                style={{
                  "--wall-tilt": `${tiltFor(card.pin.id)}deg`,
                  marginTop: dropFor(card.pin.id),
                  touchAction: draggingId ? "none" : "pan-y",
                  backgroundColor: paper.paper,
                  color: paper.text,
                }}
                onPointerDown={(event) => onCardPointerDown(event, card.pin.id)}
              >
                <PushPin color={paper.pin} />
                <span className="pointer-events-none absolute left-3 top-2.5 h-2.5 w-8 -rotate-6" style={{ background: paper.tape }} aria-hidden />

                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.14em] opacity-70">
                    <Icon size={11} />
                    {meta.label}
                  </span>
                  {card.dateKey ? <span className="ml-auto truncate text-[10px] opacity-60">{formatDay(card.dateKey)}</span> : null}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (suppressClickRef.current) {
                      suppressClickRef.current = false;
                      return;
                    }
                    onOpenPin && onOpenPin(card);
                  }}
                  className="mt-2 block w-full text-left"
                >
                  {isMoment ? (
                    <p className={`font-serif text-[0.98rem] leading-snug ${card.done ? "opacity-55" : ""}`}>{body}</p>
                  ) : (
                    <>
                      <div className={`font-serif text-base font-semibold leading-snug ${card.done ? "line-through opacity-55" : ""}`}>
                        {card.title}
                      </div>
                      {card.preview && card.preview !== card.title ? (
                        <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed opacity-80">{card.preview}</p>
                      ) : null}
                    </>
                  )}
                </button>

                {colorOpen ? (
                  <div className="mt-2 flex flex-wrap gap-1.5" data-wall-action="color">
                    {WALL_NOTE_COLORS.map((color) => {
                      const selected = paper.id === color.id;
                      return (
                        <button
                          key={color.id}
                          type="button"
                          data-wall-action="color"
                          aria-label={`${color.label} paper`}
                          aria-pressed={selected}
                          onClick={() => {
                            onChangeColor && onChangeColor(card.pin.id, color.id);
                          }}
                          className={`h-6 w-6 rounded-full border ${selected ? "border-slate-800 ring-2 ring-slate-800/30" : "border-black/10"}`}
                          style={{ background: color.paper }}
                        />
                      );
                    })}
                    <label
                      data-wall-action="color"
                      className={`relative inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border ${paper.id.startsWith("#") ? "border-slate-800 ring-2 ring-slate-800/30" : "border-black/15"}`}
                      style={{ background: paper.id.startsWith("#") ? paper.paper : "#fffdf8" }}
                      aria-label="Custom paper color"
                      title="Custom color"
                    >
                      <Plus size={12} strokeWidth={2.4} className={paper.id.startsWith("#") ? "text-current opacity-80" : "text-slate-600"} />
                      <input
                        type="color"
                        data-wall-action="color"
                        value={paper.paper}
                        aria-label="Choose any paper color"
                        className="absolute inset-0 cursor-pointer opacity-0"
                        onChange={(event) => {
                          onChangeColor && onChangeColor(card.pin.id, event.target.value);
                        }}
                      />
                    </label>
                  </div>
                ) : null}

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    data-wall-action="color"
                    aria-label={`Change color of ${card.title || meta.label}`}
                    aria-expanded={colorOpen}
                    onClick={() => setColorPinId(colorOpen ? null : card.pin.id)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full opacity-90 hover:bg-black/5 hover:opacity-100"
                  >
                    <Palette size={16} strokeWidth={2.25} />
                  </button>
                  {card.pin.itemType === "task" && card.item ? (
                    <button
                      type="button"
                      onClick={() => onToggleTask && onToggleTask(card.item)}
                      data-wall-action="done"
                      aria-label={card.done ? "Mark not done" : "Mark done"}
                      aria-pressed={card.done}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full opacity-70 hover:bg-black/5 hover:opacity-100"
                    >
                      <span className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border ${card.done ? "border-current bg-black/15" : "border-current/70 bg-white/50"}`}>
                        {card.done ? <Check size={10} strokeWidth={3} /> : null}
                      </span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onTogglePin && onTogglePin(card.pin.itemType, card.item || { id: card.pin.itemId, dateKey: card.pin.dateKey })}
                    data-wall-action="unpin"
                    aria-label={`Unpin ${card.title || meta.label}`}
                    className="wall-unpin ml-auto inline-flex h-8 w-8 items-center justify-center rounded-full opacity-80 hover:bg-black/5 hover:opacity-100"
                  >
                    <PinOff size={15} strokeWidth={2.1} />
                  </button>
                </div>
              </article>
              </div>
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
