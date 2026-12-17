import React from "react";
import { Share2 } from "lucide-react";

export default function SharedNoteBadge() {
  return (
    <span className="shrink-0 inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700 dark:bg-sky-950/40 dark:text-sky-300">
      <Share2 size={11} aria-hidden="true" />
      Shared
    </span>
  );
}
