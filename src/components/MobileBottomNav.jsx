import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Home, CheckSquare, StickyNote, Sparkles, Target, BookOpenText, LayoutGrid } from "lucide-react";

export const MOBILE_TABS = [
  { id: "home", label: "Home", Icon: Home },
  { id: "tasks", label: "Tasks", Icon: CheckSquare },
  { id: "notes", label: "Notes", Icon: StickyNote },
  { id: "journal", label: "Journal", Icon: BookOpenText },
  { id: "moments", label: "Moments", Icon: Sparkles },
  { id: "wall", label: "Wall", Icon: LayoutGrid },
  { id: "habits", label: "Habits", Icon: Target },
];

const ISLAND_EASE = [0.4, 0, 0.2, 1];
const SCROLL_PAD = 10;

function TabFace({ Icon, label, pulsing }) {
  return (
    <>
      <Icon
        size={18}
        strokeWidth={2}
        className={pulsing ? "animate-[iconPulse_0.3s_ease-out]" : ""}
      />
      <span className="text-[10px] font-semibold leading-none whitespace-nowrap">{label}</span>
    </>
  );
}

function scrollTabIntoView(scroller, tab, behavior) {
  if (!scroller || !tab) return;
  const left = tab.offsetLeft;
  const right = left + tab.offsetWidth;
  const viewLeft = scroller.scrollLeft;
  const viewRight = viewLeft + scroller.clientWidth;
  if (left < viewLeft + SCROLL_PAD) {
    scroller.scrollTo({ left: Math.max(0, left - SCROLL_PAD), behavior });
    return;
  }
  if (right > viewRight - SCROLL_PAD) {
    scroller.scrollTo({ left: right - scroller.clientWidth + SCROLL_PAD, behavior });
  }
}

export default function MobileBottomNav({ activeTab, onChangeTab }) {
  const reduceMotion = useReducedMotion();
  const scrollerRef = useRef(null);
  const trackRef = useRef(null);
  const tabRefs = useRef({});
  const didMountRef = useRef(false);
  const pulseTimerRef = useRef(null);
  const dragRef = useRef({ pointerId: null, startX: 0, startY: 0, moved: false });
  const [highlight, setHighlight] = useState(null);
  const [fade, setFade] = useState({ left: false, right: false });
  const [pulsingTab, setPulsingTab] = useState(null);

  const activeMeta = MOBILE_TABS.find((tab) => tab.id === activeTab) || null;

  const updateFades = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const maxScroll = scroller.scrollWidth - scroller.clientWidth;
    const overflow = maxScroll > 2;
    setFade({
      left: overflow && scroller.scrollLeft > 2,
      right: overflow && scroller.scrollLeft < maxScroll - 2,
    });
  }, []);

  const measureHighlight = useCallback(() => {
    const tab = tabRefs.current[activeTab];
    if (!tab) {
      setHighlight(null);
      return;
    }
    setHighlight({ left: tab.offsetLeft, width: tab.offsetWidth });
  }, [activeTab]);

  useLayoutEffect(() => {
    measureHighlight();
    const scroller = scrollerRef.current;
    const tab = tabRefs.current[activeTab];
    const behavior = !didMountRef.current || reduceMotion ? "auto" : "smooth";
    scrollTabIntoView(scroller, tab, behavior);
    didMountRef.current = true;
    updateFades();
  }, [activeTab, measureHighlight, reduceMotion, updateFades]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    if (!scroller) return undefined;

    const onScroll = () => updateFades();
    scroller.addEventListener("scroll", onScroll, { passive: true });

    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
      measureHighlight();
      updateFades();
    }) : null;
    observer?.observe(scroller);
    if (track) observer?.observe(track);

    const onResize = () => {
      measureHighlight();
      updateFades();
    };
    window.addEventListener("resize", onResize);

    return () => {
      scroller.removeEventListener("scroll", onScroll);
      observer?.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [measureHighlight, updateFades]);

  useEffect(() => () => {
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
  }, []);

  function handlePointerDown(event) {
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  }

  function handlePointerMove(event) {
    const drag = dragRef.current;
    if (drag.pointerId !== event.pointerId || drag.moved) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 8) drag.moved = true;
  }

  function handleTabClick(id) {
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }
    setPulsingTab(id);
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = setTimeout(() => setPulsingTab(null), 300);
    onChangeTab && onChangeTab(id);
  }

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 sm:hidden pointer-events-none safe-pb"
      aria-label="Primary"
    >
      <div className="px-3 pb-2 pt-1">
        <div className="pointer-events-auto relative mx-auto max-w-lg overflow-hidden rounded-[1.35rem] border border-slate-200/80 dark:border-slate-700/80 bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl shadow-[0_10px_40px_rgba(15,23,42,0.14)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.45)] px-1.5 py-1.5">
          <div
            ref={scrollerRef}
            className="mobile-nav-scroller overflow-x-auto overflow-y-hidden"
          >
            <div
              ref={trackRef}
              className="relative flex min-w-full"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
            >
              {MOBILE_TABS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  ref={(node) => {
                    if (node) tabRefs.current[id] = node;
                    else delete tabRefs.current[id];
                  }}
                  type="button"
                  aria-current={activeTab === id ? "page" : undefined}
                  onClick={() => handleTabClick(id)}
                  className="relative z-10 flex h-12 min-w-[4rem] flex-[1_0_4rem] snap-center flex-col items-center justify-center gap-0.5 rounded-2xl px-1.5 text-slate-500 dark:text-slate-400"
                >
                  <TabFace Icon={Icon} label={label} pulsing={pulsingTab === id} />
                </button>
              ))}
              {highlight && activeMeta && (
                <motion.div
                  aria-hidden
                  className="pointer-events-none absolute top-0 z-20 flex h-12 flex-col items-center justify-center gap-0.5 rounded-2xl bg-slate-900 px-1.5 text-white dark:bg-slate-100 dark:text-slate-900"
                  initial={false}
                  animate={{ left: highlight.left, width: highlight.width }}
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : { duration: 0.55, ease: ISLAND_EASE }
                  }
                >
                  <TabFace
                    Icon={activeMeta.Icon}
                    label={activeMeta.label}
                    pulsing={pulsingTab === activeMeta.id}
                  />
                </motion.div>
              )}
            </div>
          </div>
          {fade.left && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 z-30 w-8 rounded-l-[1.35rem] bg-gradient-to-r from-white via-white/80 to-transparent dark:from-slate-900 dark:via-slate-900/80"
            />
          )}
          {fade.right && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-0 z-30 w-8 rounded-r-[1.35rem] bg-gradient-to-l from-white via-white/80 to-transparent dark:from-slate-900 dark:via-slate-900/80"
            />
          )}
        </div>
      </div>
    </nav>
  );
}
