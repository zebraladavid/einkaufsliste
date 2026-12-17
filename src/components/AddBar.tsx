"use client";
import { useMemo, useRef, useState } from "react";
import type { Mapping, Store } from "@/lib/types";

/** Eingabeleiste unten mit Autocomplete aus dem gelernten Wörterbuch. */
export function AddBar({
  mappings,
  stores,
  placeholder,
  onAdd,
  onImport,
}: {
  mappings: Mapping[];
  stores: Store[];
  placeholder: string;
  onAdd: (text: string) => Promise<void>;
  onImport: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Autocomplete bezieht sich auf das letzte Segment ("Milch, Ba|" -> "Ba")
  const lastSegment = text.split(/,|\s+und\s+/i).pop()?.trim().toLowerCase() ?? "";
  const suggestions = useMemo(() => {
    if (lastSegment.length < 2) return [];
    const storeName = new Map(stores.map((s) => [s.id, s.name]));
    return mappings
      .filter((m) => m.term.includes(lastSegment) || m.display_name.toLowerCase().includes(lastSegment))
      .sort((a, b) => {
        const as = a.term.startsWith(lastSegment) ? 0 : 1;
        const bs = b.term.startsWith(lastSegment) ? 0 : 1;
        return as - bs || b.use_count - a.use_count;
      })
      .slice(0, 6)
      .map((m) => ({ ...m, storeName: storeName.get(m.store_id) ?? "" }));
  }, [lastSegment, mappings, stores]);

  function pick(name: string) {
    const idx = Math.max(text.lastIndexOf(","), text.toLowerCase().lastIndexOf(" und "));
    const head = idx >= 0 ? text.slice(0, idx + (text[idx] === "," ? 1 : 5)) + " " : "";
    setText((head + name).replace(/\s+/g, " ").trimStart());
    inputRef.current?.focus();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await onAdd(text);
      setText("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-3 pt-2 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
      {focused && suggestions.length > 0 && (
        <ul className="no-scrollbar mx-auto mb-2 flex max-w-2xl gap-2 overflow-x-auto" role="listbox">
          {suggestions.map((s) => (
            <li key={s.term}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(s.display_name)}
                className="flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-3.5 py-2 text-sm dark:bg-slate-800"
              >
                {s.display_name}
                <span className="text-xs text-slate-500">{s.storeName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="mx-auto flex max-w-2xl items-center gap-2">
        <button
          type="button"
          onClick={onImport}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Text einfügen / Schnell-Import"
          title="Schnell-Import"
        >
          📋
        </button>
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          enterKeyHint="done"
          autoCapitalize="sentences"
          className="h-12 min-w-0 flex-1 rounded-full border border-slate-300 bg-slate-50 px-5 text-base outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 dark:border-slate-700 dark:bg-slate-900"
          aria-label="Artikel hinzufügen"
        />
        <button
          disabled={busy || !text.trim()}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-600 text-2xl text-white active:bg-brand-700 disabled:opacity-40"
          aria-label="Hinzufügen"
        >
          +
        </button>
      </form>
    </div>
  );
}
