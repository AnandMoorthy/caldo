import React, { useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { format, parseISO } from "date-fns";
import { Clock, Tag, X } from "lucide-react";
import { loadMomentCategories } from "../utils/storage";

const MOOD_EMOJIS = {
  happy: "😊",
  sad: "😢",
  tired: "😴",
  frustrated: "😤",
  excited: "🎉",
  calm: "😌",
  anxious: "😰",
  motivated: "💪",
  thoughtful: "🤔",
  grateful: "😍",
};

const MOOD_NAMES = {
  happy: "Happy",
  sad: "Sad",
  tired: "Tired",
  frustrated: "Frustrated",
  excited: "Excited",
  calm: "Calm",
  anxious: "Anxious",
  motivated: "Motivated",
  thoughtful: "Thoughtful",
  grateful: "Grateful",
};

function momentTime(moment) {
  const raw = moment?.createdAt || moment?.updatedAt;
  if (!raw) return "";
  try {
    const date = typeof raw?.toDate === "function" ? raw.toDate() : new Date(raw);
    if (Number.isNaN(date.getTime())) return "";
    return format(date, "EEE, MMM d, yyyy · h:mm a");
  } catch {
    try {
      return format(parseISO(String(raw)), "EEE, MMM d, yyyy");
    } catch {
      return "";
    }
  }
}

export default function WallMomentDrawer({ open, moment, onClose }) {
  const categoryName = useMemo(() => {
    if (!moment?.category) return "";
    const categories = loadMomentCategories();
    const match = (Array.isArray(categories) ? categories : []).find((item) => item?.id === moment.category);
    return match?.name || moment.category;
  }, [moment]);

  return (
    <AnimatePresence>
      {open && moment ? (
        <motion.aside
          key="wall-moment-drawer"
          initial={{ x: "100%" }}
          animate={{ x: 0 }}
          exit={{ x: "100%" }}
          transition={{ type: "spring", stiffness: 280, damping: 28 }}
          className="fixed right-0 top-0 z-[70] flex h-dvh w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
          aria-label="Moment"
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Moment</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">Pinned moment</div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 touch-manipulation"
              aria-label="Close moment"
            >
              <X size={18} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-4">
            <p className="whitespace-pre-wrap text-base leading-relaxed text-slate-800 dark:text-slate-100">
              {moment.content}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span aria-hidden>{MOOD_EMOJIS[moment.mood] || "😊"}</span>
                {MOOD_NAMES[moment.mood] || "Moment"}
              </span>
              {momentTime(moment) ? (
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} />
                  {momentTime(moment)}
                </span>
              ) : null}
              {categoryName ? (
                <span className="inline-flex items-center gap-1">
                  <Tag size={12} />
                  {categoryName}
                </span>
              ) : null}
            </div>
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}
