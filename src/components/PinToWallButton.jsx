import React from "react";
import { Pin } from "lucide-react";

export default function PinToWallButton({
  pinned = false,
  onClick,
  compact = false,
  className = "",
}) {
  const label = pinned ? "Unpin from wall" : "Pin to wall";
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick && onClick();
      }}
      className={`inline-flex items-center justify-center rounded-md touch-manipulation transition-colors ${
        compact ? "h-8 w-8" : "h-8 gap-1.5 px-2.5 text-xs font-medium"
      } ${
        pinned
          ? "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300"
          : "text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
      } ${className}`}
      data-tip={label}
      aria-label={label}
      aria-pressed={pinned}
      title={label}
    >
      <Pin size={14} className={pinned ? "fill-current" : ""} />
      {compact ? null : <span className="hidden sm:inline">{pinned ? "On wall" : "Pin to wall"}</span>}
    </button>
  );
}
