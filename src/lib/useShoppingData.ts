"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase-browser";
import type { Category, Item, Mapping, Store } from "./types";

export type ShoppingData = {
  stores: Store[];
  categories: Category[];
  items: Item[];
  mappings: Mapping[];
};

const EMPTY: ShoppingData = { stores: [], categories: [], items: [], mappings: [] };

/**
 * Lädt alle Daten und hält sie per Supabase Realtime synchron
 * (Alexa, dein Handy, Handy vom Partner).
 */
export function useShoppingData(enabled: boolean) {
  const [data, setData] = useState<ShoppingData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const sb = supabase();
    const [stores, categories, items, mappings] = await Promise.all([
      sb.from("stores").select("*").order("sort_order").order("name"),
      sb.from("categories").select("*").order("sort_order"),
      sb.from("items").select("*").order("created_at"),
      sb.from("item_mappings").select("*").order("use_count", { ascending: false }),
    ]);
    const err = stores.error ?? categories.error ?? items.error ?? mappings.error;
    if (err) {
      setError(err.message);
    } else {
      setError(null);
      setData({
        stores: stores.data as Store[],
        categories: categories.data as Category[],
        items: items.data as Item[],
        mappings: mappings.data as Mapping[],
      });
    }
    setLoading(false);
  }, []);

  const scheduleReload = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(load, 150);
  }, [load]);

  useEffect(() => {
    if (!enabled) return;
    load();
    const sb = supabase();
    const channel = sb.channel("shopping");
    for (const table of ["items", "stores", "categories", "item_mappings"]) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, scheduleReload);
    }
    channel.subscribe();

    const onVisible = () => document.visibilityState === "visible" && scheduleReload();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", scheduleReload);
    return () => {
      sb.removeChannel(channel);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", scheduleReload);
    };
  }, [enabled, load, scheduleReload]);

  /** Optimistisches Update für flüssige Bedienung im Laden. */
  const patchItems = useCallback((fn: (items: Item[]) => Item[]) => {
    setData((d) => ({ ...d, items: fn(d.items) }));
  }, []);

  return { data, loading, error, reload: load, patchItems };
}
