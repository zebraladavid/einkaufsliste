"use client";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Link from "next/link";
import { useMemo, useState } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { supabase } from "@/lib/supabase-browser";
import type { Category, Store } from "@/lib/types";
import { useShoppingData } from "@/lib/useShoppingData";

const input =
  "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950";
const iconBtn =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800";

function slugify(s: string) {
  return (
    s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "laden"
  ) + "-" + Math.random().toString(36).slice(2, 6);
}

async function persistOrder(table: "stores" | "categories", ids: string[]) {
  const sb = supabase();
  await Promise.all(ids.map((id, idx) => sb.from(table).update({ sort_order: idx + 1 }).eq("id", id)));
}

export function Settings() {
  const { data, loading, reload } = useShoppingData(true);
  const { stores, categories, mappings } = data;
  const [selected, setSelected] = useState<string | null>(null);
  const [newStore, setNewStore] = useState("");
  const [filter, setFilter] = useState("");
  const sb = supabase();

  const store = stores.find((s) => s.id === (selected ?? stores[0]?.id));
  const storeCats = useMemo(
    () => categories.filter((c) => c.store_id === store?.id).sort((a, b) => a.sort_order - b.sort_order),
    [categories, store?.id]
  );

  async function addStore(e: React.FormEvent) {
    e.preventDefault();
    const name = newStore.trim();
    if (!name) return;
    const { data: created } = await sb
      .from("stores")
      .insert({ name, slug: slugify(name), aliases: [name.toLowerCase()], sort_order: stores.length + 1 })
      .select()
      .single();
    setNewStore("");
    await reload();
    if (created) setSelected(created.id);
  }

  async function moveStore(idx: number, dir: -1 | 1) {
    const ids = stores.map((s) => s.id);
    const next = arrayMove(ids, idx, idx + dir);
    await persistOrder("stores", next);
    reload();
  }

  if (loading) return <p className="p-8 text-center text-slate-400">Lade…</p>;

  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const filteredMappings = mappings
    .filter((m) => !filter || m.term.includes(filter.toLowerCase()))
    .sort((a, b) => a.term.localeCompare(b.term, "de"));

  return (
    <div className="pb-safe mx-auto min-h-dvh max-w-2xl px-4 pb-16">
      <header className="pt-safe sticky top-0 z-10 -mx-4 mb-4 flex items-center gap-2 border-b border-slate-200 bg-slate-50/95 px-2 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
        <Link href="/" className={iconBtn} aria-label="Zurück">←</Link>
        <h1 className="text-xl font-bold">Einstellungen</h1>
      </header>

      {/* Läden */}
      <section className="mb-8">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">Läden (Tab-Reihenfolge)</h2>
        <ul className="mb-3 overflow-hidden rounded-2xl bg-white shadow-sm dark:bg-slate-900">
          {stores.map((s, idx) => (
            <li key={s.id} className="flex items-center gap-1 border-b border-slate-100 pl-4 last:border-0 dark:border-slate-800">
              <button onClick={() => setSelected(s.id)} className="flex min-h-12 flex-1 items-center gap-3 text-left">
                <span className="h-3 w-3 rounded-full" style={{ background: s.color }} />
                <span className={store?.id === s.id ? "font-bold" : ""}>{s.name}</span>
              </button>
              <button className={iconBtn} disabled={idx === 0} onClick={() => moveStore(idx, -1)} aria-label={`${s.name} nach oben`}>↑</button>
              <button className={iconBtn} disabled={idx === stores.length - 1} onClick={() => moveStore(idx, 1)} aria-label={`${s.name} nach unten`}>↓</button>
            </li>
          ))}
        </ul>
        <form onSubmit={addStore} className="flex gap-2">
          <input className={input} placeholder="Neuer Laden, z. B. Aldi" value={newStore} onChange={(e) => setNewStore(e.target.value)} />
          <button className="min-h-11 shrink-0 rounded-xl bg-brand-600 px-4 font-semibold text-white">Anlegen</button>
        </form>
      </section>

      {store && (
        <StoreEditor key={store.id} store={store} categories={storeCats} reload={reload}
          onDeleted={() => setSelected(null)} />
      )}

      {/* Wörterbuch */}
      <section className="mb-8">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">
          Gelerntes Wörterbuch ({mappings.length})
        </h2>
        <input className={`${input} mb-2`} placeholder="Suchen…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <ul className="max-h-96 overflow-y-auto rounded-2xl bg-white shadow-sm dark:bg-slate-900">
          {filteredMappings.map((m) => (
            <li key={m.term} className="flex items-center gap-2 border-b border-slate-100 py-1 pl-4 last:border-0 dark:border-slate-800">
              <span className="flex-1 truncate">{m.display_name}</span>
              <span className="truncate text-xs text-slate-500">
                {storeName.get(m.store_id)}{m.category_id ? ` · ${catName.get(m.category_id)}` : ""}
              </span>
              <button className={iconBtn} aria-label={`${m.display_name} vergessen`}
                onClick={async () => { await sb.from("item_mappings").delete().eq("term", m.term); reload(); }}>
                🗑
              </button>
            </li>
          ))}
        </ul>
      </section>

      <button onClick={() => sb.auth.signOut().then(() => (window.location.href = `${BASE_PATH}/`))}
        className="min-h-12 w-full rounded-xl border border-slate-300 font-semibold dark:border-slate-700">
        Abmelden
      </button>
    </div>
  );
}

function StoreEditor({
  store, categories, reload, onDeleted,
}: {
  store: Store;
  categories: Category[];
  reload: () => Promise<void>;
  onDeleted: () => void;
}) {
  const sb = supabase();
  const [name, setName] = useState(store.name);
  const [aliases, setAliases] = useState(store.aliases.join(", "));
  const [color, setColor] = useState(store.color);
  const [order, setOrder] = useState<Category[]>(categories);
  const [newCat, setNewCat] = useState("");

  // Server-Stand übernehmen, wenn sich Kategorien geändert haben (Realtime)
  const serverKey = categories.map((c) => `${c.id}:${c.name}:${c.sort_order}`).join("|");
  const [lastKey, setLastKey] = useState(serverKey);
  if (serverKey !== lastKey) {
    setLastKey(serverKey);
    setOrder(categories);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  async function reorder(next: Category[]) {
    setOrder(next);
    await persistOrder("categories", next.map((c) => c.id));
    reload();
  }

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = order.findIndex((c) => c.id === e.active.id);
    const to = order.findIndex((c) => c.id === e.over!.id);
    reorder(arrayMove(order, from, to));
  }

  async function saveStore() {
    const list = aliases.split(",").map((a) => a.trim().toLowerCase()).filter(Boolean);
    await sb.from("stores").update({ name: name.trim() || store.name, aliases: list, color }).eq("id", store.id);
    reload();
  }

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCat.trim()) return;
    await sb.from("categories").insert({ store_id: store.id, name: newCat.trim(), sort_order: order.length + 1 });
    setNewCat("");
    reload();
  }

  async function deleteStore() {
    if (!confirm(`„${store.name}“ löschen? Offene Artikel landen in „Unsortiert“, gelernte Zuordnungen für diesen Laden werden entfernt.`)) return;
    await sb.from("stores").delete().eq("id", store.id);
    onDeleted();
    reload();
  }

  return (
    <section className="mb-8 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
      <h2 className="mb-3 text-lg font-bold">{store.name} bearbeiten</h2>
      <div className="mb-4 grid gap-2">
        <label className="text-sm text-slate-500">Name
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} onBlur={saveStore} />
        </label>
        <label className="text-sm text-slate-500">Präfixe für Sprache/Text (kommagetrennt)
          <input className={input} value={aliases} onChange={(e) => setAliases(e.target.value)} onBlur={saveStore}
            placeholder="z. B. e-center, edeka" />
        </label>
        <label className="flex items-center gap-3 text-sm text-slate-500">Farbe
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} onBlur={saveStore}
            className="h-11 w-16 rounded-lg border border-slate-300 bg-transparent dark:border-slate-700" />
        </label>
      </div>

      <h3 className="mb-1 text-sm font-bold uppercase tracking-wide text-slate-500">Laufweg</h3>
      <p className="mb-2 text-xs text-slate-500">Ziehen (≡) oder Pfeile nutzen. Oben = zuerst im Laden.</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={order.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          <ol className="mb-3 overflow-hidden rounded-2xl bg-white shadow-sm dark:bg-slate-900">
            {order.map((c, idx) => (
              <CategoryRow key={c.id} cat={c} idx={idx} total={order.length} reload={reload}
                onMove={(dir) => reorder(arrayMove(order, idx, idx + dir))} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <form onSubmit={addCategory} className="mb-4 flex gap-2">
        <input className={input} placeholder="Neue Kategorie / Gang" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
        <button className="min-h-11 shrink-0 rounded-xl bg-brand-600 px-4 font-semibold text-white">+</button>
      </form>

      <button onClick={deleteStore} className="min-h-11 w-full rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950">
        Laden löschen
      </button>
    </section>
  );
}

function CategoryRow({
  cat, idx, total, onMove, reload,
}: {
  cat: Category;
  idx: number;
  total: number;
  onMove: (dir: -1 | 1) => void;
  reload: () => Promise<void>;
}) {
  const sb = supabase();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: cat.id });
  const [name, setName] = useState(cat.name);

  async function rename() {
    const n = name.trim();
    if (!n || n === cat.name) return setName(cat.name);
    await sb.from("categories").update({ name: n }).eq("id", cat.id);
    reload();
  }

  async function remove() {
    if (!confirm(`Kategorie „${cat.name}“ löschen? Artikel darin werden zu „Ohne Kategorie“.`)) return;
    await sb.from("categories").delete().eq("id", cat.id);
    reload();
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-1 border-b border-slate-100 bg-white px-1 last:border-0 dark:border-slate-800 dark:bg-slate-900 ${
        isDragging ? "relative z-10 shadow-lg" : ""
      }`}
    >
      <button {...attributes} {...listeners} className={`${iconBtn} cursor-grab touch-none`} aria-label={`${cat.name} verschieben`}>≡</button>
      <span className="w-6 text-center text-sm text-slate-400">{idx + 1}</span>
      <input value={name} onChange={(e) => setName(e.target.value)} onBlur={rename}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="min-h-11 min-w-0 flex-1 bg-transparent px-2 text-base outline-none focus:underline" aria-label="Kategoriename" />
      <button className={iconBtn} disabled={idx === 0} onClick={() => onMove(-1)} aria-label="Nach oben">↑</button>
      <button className={iconBtn} disabled={idx === total - 1} onClick={() => onMove(1)} aria-label="Nach unten">↓</button>
      <button className={iconBtn} onClick={remove} aria-label={`${cat.name} löschen`}>🗑</button>
    </li>
  );
}
