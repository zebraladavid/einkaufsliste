import type { SupabaseClient } from "@supabase/supabase-js";
import { parseInput } from "./parse.ts";
import { buildSpeech, resolveEntries, type ResolvedItem } from "./resolve.ts";
import type { Item, Store } from "./types.ts";

export type IngestResult = {
  added: ResolvedItem[];
  duplicates: string[];
  unsorted: number;
  speech: string;
};

/**
 * Freitext -> Artikel in der Datenbank. Wird vom Alexa-Webhook (Server,
 * service_role) und von der App (Client, eingeloggter Nutzer) genutzt.
 */
export async function ingestText(
  sb: SupabaseClient,
  text: string,
  opts: { source: Item["source"]; defaultStoreId?: string | null }
): Promise<IngestResult> {
  const [stores, mappings, active] = await Promise.all([
    sb.from("stores").select("id,name,aliases"),
    sb.from("item_mappings").select("term,store_id,category_id"),
    sb.from("items").select("term").eq("checked", false),
  ]);
  for (const r of [stores, mappings, active]) if (r.error) throw r.error;

  const storeList = (stores.data ?? []) as Pick<Store, "id" | "name" | "aliases">[];
  const parsed = parseInput(text, storeList);
  const { items, duplicates } = resolveEntries(parsed, mappings.data ?? [], {
    defaultStoreId: opts.defaultStoreId ?? null,
    activeTerms: (active.data ?? []).map((r) => r.term as string),
  });

  if (items.length) {
    const { error } = await sb.from("items").insert(
      items.map((i) => ({
        name: i.name,
        term: i.term,
        store_id: i.store_id,
        category_id: i.category_id,
        source: opts.source,
      }))
    );
    if (error) throw error;
  }

  return {
    added: items,
    duplicates,
    unsorted: items.filter((i) => !i.store_id).length,
    speech: buildSpeech(items, duplicates, storeList),
  };
}

/** Zuordnung im Wörterbuch merken (Laden + optional Kategorie). */
export async function learnMapping(
  sb: SupabaseClient,
  m: { term: string; displayName: string; storeId: string; categoryId: string | null }
) {
  const { data: existing } = await sb
    .from("item_mappings")
    .select("use_count")
    .eq("term", m.term)
    .maybeSingle();
  const { error } = await sb.from("item_mappings").upsert({
    term: m.term,
    display_name: m.displayName,
    store_id: m.storeId,
    category_id: m.categoryId,
    use_count: (existing?.use_count ?? 0) + 1,
  });
  if (error) throw error;
}
