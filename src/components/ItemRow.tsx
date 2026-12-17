"use client";
import type { Item } from "@/lib/types";

export function ItemRow({
  item,
  onToggle,
  onMore,
  tag,
}: {
  item: Item;
  onToggle: () => void;
  onMore: () => void;
  tag?: string;
}) {
  return (
    <li className="animate-item-in flex items-stretch border-b border-slate-100 last:border-0 dark:border-slate-800">
      <button
        onClick={onToggle}
        className="flex min-h-14 flex-1 items-center gap-4 px-4 py-3 text-left active:bg-slate-100 dark:active:bg-slate-800"
        aria-pressed={item.checked}
        aria-label={`${item.name} ${item.checked ? "zurück auf die Liste" : "abhaken"}`}
      >
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition ${
            item.checked
              ? "border-brand-600 bg-brand-600 text-white"
              : "border-slate-300 dark:border-slate-600"
          }`}
        >
          {item.checked && (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={3}>
              <path d="M5 12l5 5L20 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[17px] ${item.checked ? "text-slate-400 line-through" : ""}`}>
            {item.name}
          </span>
          {tag && <span className="block truncate text-xs text-slate-500">{tag}</span>}
        </span>
        {item.source === "alexa" && !item.checked && (
          <span className="text-xs text-sky-600 dark:text-sky-400" title="Von Alexa">◉</span>
        )}
      </button>
      <button
        onClick={onMore}
        className="flex w-12 items-center justify-center text-xl text-slate-400 active:bg-slate-100 dark:active:bg-slate-800"
        aria-label={`Optionen für ${item.name}`}
      >
        ⋯
      </button>
    </li>
  );
}
