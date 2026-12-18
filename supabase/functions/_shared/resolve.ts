import { termVariants, type ParsedEntry, type StoreLite } from "./parse.ts";

export type MappingLite = {
  term: string;
  store_id: string;
  category_id: string | null;
};

export type ResolvedItem = {
  name: string;
  term: string;
  store_id: string | null;
  category_id: string | null;
  /** true, wenn der Artikel aus dem Wörterbuch bekannt war */
  known: boolean;
};

export type ResolveOptions = {
  /** Fallback-Laden für unbekannte Artikel (z. B. aktiver Tab in der App) */
  defaultStoreId?: string | null;
  /** Begriffe, die bereits aktiv (nicht abgehakt) auf der Liste stehen */
  activeTerms?: Iterable<string>;
};

export type ResolveResult = { items: ResolvedItem[]; duplicates: string[] };

export function findMapping(
  term: string,
  byTerm: Map<string, MappingLite>
): MappingLite | undefined {
  for (const v of termVariants(term)) {
    const m = byTerm.get(v);
    if (m) return m;
  }
  return undefined;
}

/**
 * Gesprochene Listen kommen oft ohne "und": "Milch Brot Käse". Ist jedes Wort
 * (bzw. jede Wortgruppe, z. B. "rote paprika") ein bekannter Artikel, wird der
 * Eintrag aufgeteilt. Sonst bleibt er unverändert – unbekannte Mehrwort-Artikel
 * wie "frischer Schnittlauch" werden also nie zerrissen.
 */
export function splitByDictionary(
  entry: ParsedEntry,
  byTerm: Map<string, MappingLite>
): ParsedEntry[] {
  const words = entry.term.split(" ").filter(Boolean);
  if (words.length < 2 || findMapping(entry.term, byTerm)) return [entry];

  // Gierig die längste bekannte Wortgruppe ab jeder Position suchen
  const segments: [number, number][] = [];
  for (let i = 0; i < words.length; ) {
    let end = 0;
    for (let j = words.length; j > i; j--) {
      if (findMapping(words.slice(i, j).join(" "), byTerm)) {
        end = j;
        break;
      }
    }
    if (!end) return [entry];
    segments.push([i, end]);
    i = end;
  }
  if (segments.length < 2) return [entry];

  // Anzeigenamen aus den Originalwörtern (Schreibweise bleibt); Mengenangaben
  // vor dem ersten Artikel ("2 Liter Milch Brot") bleiben am ersten Artikel.
  const nameWords = entry.name.split(/\s+/).filter(Boolean);
  const offset = nameWords.length - words.length;
  const aligned =
    offset >= 0 &&
    words.every((w, k) => nameWords[offset + k].toLowerCase().replace(/[.,;:!?]/g, "") === w);

  return segments.map(([from, to], idx) => {
    const term = words.slice(from, to).join(" ");
    let name = aligned
      ? nameWords.slice(idx === 0 ? 0 : offset + from, offset + to).join(" ")
      : term;
    name = name.charAt(0).toUpperCase() + name.slice(1);
    return { ...entry, name, term };
  });
}

/**
 * Priorität für den Laden:
 *   1. explizites Präfix/Suffix ("dm Zahnpasta")
 *   2. Wörterbuch
 *   3. Laden aus vorherigem Präfix in derselben Eingabe
 *   4. defaultStoreId (aktiver Tab)
 *   5. null -> Tab "Unsortiert"
 * Die Kategorie kommt aus dem Wörterbuch, aber nur wenn der Laden passt.
 */
export function resolveEntries(
  entries: ParsedEntry[],
  mappings: MappingLite[],
  opts: ResolveOptions = {}
): ResolveResult {
  const byTerm = new Map(mappings.map((m) => [m.term, m]));
  const seen = new Set<string>();
  for (const t of opts.activeTerms ?? []) seen.add(t);

  const items: ResolvedItem[] = [];
  const duplicates: string[] = [];

  for (const e of entries.flatMap((entry) => splitByDictionary(entry, byTerm))) {
    if (seen.has(e.term)) {
      duplicates.push(e.name);
      continue;
    }
    seen.add(e.term);

    const mapping = findMapping(e.term, byTerm);
    const storeId =
      e.storeId ?? mapping?.store_id ?? e.hintStoreId ?? opts.defaultStoreId ?? null;
    const categoryId =
      mapping && mapping.store_id === storeId ? mapping.category_id : null;

    items.push({
      name: e.name,
      term: mapping?.term ?? e.term,
      store_id: storeId,
      category_id: categoryId,
      known: !!mapping,
    });
  }
  return { items, duplicates };
}

/** Kurze Antwort für Alexa, z. B. "Milch und Bananen für Lidl. Kerze ist neu …" */
export function buildSpeech(
  items: ResolvedItem[],
  duplicates: string[],
  stores: StoreLite[]
): string {
  if (items.length === 0 && duplicates.length === 0) {
    return "Ich habe leider keinen Artikel verstanden.";
  }
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const groups = new Map<string, string[]>();
  const unsorted: string[] = [];
  for (const it of items) {
    if (it.store_id) {
      const key = storeName.get(it.store_id) ?? "einen Laden";
      groups.set(key, [...(groups.get(key) ?? []), it.name]);
    } else {
      unsorted.push(it.name);
    }
  }

  const parts: string[] = [];
  for (const [store, names] of groups) parts.push(`${joinDe(names)} für ${store}`);
  let speech = parts.length ? `Okay, ${parts.join(", ")}.` : "";
  if (unsorted.length) {
    speech += ` ${joinDe(unsorted)} ${unsorted.length === 1 ? "ist" : "sind"} neu und ${
      unsorted.length === 1 ? "liegt" : "liegen"
    } unter Unsortiert.`;
  }
  if (duplicates.length) {
    speech += ` ${joinDe(duplicates)} ${duplicates.length === 1 ? "stand" : "standen"} schon drauf.`;
  }
  return speech.trim();
}

export function joinDe(list: string[]): string {
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")} und ${list[list.length - 1]}`;
}
