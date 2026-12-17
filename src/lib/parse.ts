/**
 * Zerlegt Freitext (Alexa, eingefügte Listen, Eingabeleiste) in einzelne
 * Artikel, erkennt Laden-Präfixe ("dm Zahnpasta", "Käse bei Lidl") und
 * erzeugt normalisierte Begriffe für das Wörterbuch.
 *
 * Reine Funktionen ohne Datenbankzugriff – siehe tests/parse.test.ts.
 */

export type StoreLite = { id: string; name: string; aliases: string[] };

export type ParsedEntry = {
  /** Anzeigename, z. B. "2 Liter Milch" */
  name: string;
  /** Normalisierter Begriff fürs Wörterbuch, z. B. "milch" */
  term: string;
  /** Explizit genannter Laden ("dm Zahnpasta", "Käse bei Lidl") */
  storeId: string | null;
  /**
   * Laden aus einem vorherigen Präfix ("dm Zahnpasta und Duschgel" ->
   * Duschgel bekommt dm als Hinweis). Gilt nur, wenn der Artikel nicht
   * im Wörterbuch steht.
   */
  hintStoreId: string | null;
};

const PREPOSITIONS = "(?:bei|beim|von|vom|im|in|für|fürs|aus dem|aus|zu)";

const FILLER_WORDS = [
  "noch",
  "bitte",
  "auch",
  "mal",
  "etwas",
  "ein paar",
  "paar",
  "ein",
  "eine",
  "einen",
  "einer",
  "eins",
  "neue",
  "neuen",
  "neues",
  "neuer",
  "und",
];

const NUMBER_WORDS =
  "zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|halbe?n?|anderthalb|eineinhalb";

const UNITS =
  "x|×|stück|stk\\.?|packung(?:en)?|packs?|pck\\.?|päckchen|beutel|tüten?|flaschen?|dosen?|gläser|glas|kisten?|kästen|kasten|liter|l|kg|kilo|g|gramm|ml|becher|bund|netze?|rollen?|tafeln?|tuben?|schalen?";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Regex-Fragment für einen Alias, tolerant gegenüber "d. m." / "E Center". */
function aliasPattern(alias: string): string {
  return alias
    .trim()
    .toLowerCase()
    .split(/[\s.\-]+/)
    .filter(Boolean)
    .map(escapeRe)
    .join("[\\s.\\-]*");
}

/** Text an Kommas, Zeilenumbrüchen, Semikolons und " und " aufteilen. */
export function splitInput(text: string): string[] {
  return text
    .split(/\r?\n|[,;]|\s+(?:und|sowie|plus|&|and)\s+/i)
    .map(stripListDecoration)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Aufzählungszeichen, Checkboxen und Nummerierungen entfernen. */
function stripListDecoration(s: string): string {
  return s
    .replace(/^\s*\[\s?[xX✓ ]?\s?\]\s*/, "")
    .replace(/^\s*[-*•·–—▪●○◦☐☑✓✔]+\s*/, "")
    .replace(/^\s*\d+[.)]\s+/, "")
    .replace(/^[\s"'„“”‚‘’.!?:]+|[\s"'„“”‚‘’.!?:]+$/g, "");
}

function stripFillers(s: string): string {
  const re = new RegExp(`^(?:${FILLER_WORDS.map(escapeRe).join("|")})\\s+`, "i");
  const reEnd = /\s+(?:bitte|auch|noch|kaufen|besorgen|mitbringen)$/i;
  let prev: string;
  let out = s.trim();
  do {
    prev = out;
    out = out.replace(re, "").replace(reEnd, "").trim();
  } while (out !== prev);
  return out;
}

/** Normalisierter Begriff fürs Wörterbuch (ohne Menge, Füllwörter, Satzzeichen). */
export function normalizeTerm(input: string): string {
  let s = stripFillers(stripListDecoration(input.toLowerCase()));
  const qty = new RegExp(
    `^(?:\\d+(?:[.,]\\d+)?|${NUMBER_WORDS})\\s*(?:(?:${UNITS})\\b\\.?)?\\s*(?:(?:von|vom)\\s+)?`,
    "i"
  );
  s = s.replace(qty, "");
  s = stripFillers(s);
  return s
    .replace(/[.,;:!?"'„“”()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Anzeigename: Füllwörter weg, Menge bleibt, erster Buchstabe groß. */
export function displayName(input: string): string {
  const s = stripFillers(stripListDecoration(input)).replace(/\s+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

type StoreMatch = { store: StoreLite; rest: string; kind: "prefix" | "suffix" };

/** Erkennt "dm Zahnpasta", "bei Lidl: Käse" oder "Käse bei Lidl". */
export function detectStore(segment: string, stores: StoreLite[]): StoreMatch | null {
  const candidates = stores
    .flatMap((store) =>
      [store.name, ...store.aliases].map((alias) => ({ store, alias: aliasPattern(alias) }))
    )
    .filter((c) => c.alias.length > 0)
    .sort((a, b) => b.alias.length - a.alias.length);

  for (const { store, alias } of candidates) {
    const prefix = new RegExp(
      `^(?:${PREPOSITIONS}\\s+)?${alias}\\.?(?:\\s*[:\\-–]\\s*|\\s+)(.+)$`,
      "i"
    );
    const m = segment.match(prefix);
    if (m && m[1].trim()) return { store, rest: m[1].trim(), kind: "prefix" };
  }
  for (const { store, alias } of candidates) {
    const suffix = new RegExp(`^(.+?)\\s+${PREPOSITIONS}\\s+(?:dem\\s+|der\\s+)?${alias}\\.?$`, "i");
    const m = segment.match(suffix);
    if (m && m[1].trim()) return { store, rest: m[1].trim(), kind: "suffix" };
  }
  return null;
}

/** Komplette Eingabe in Artikel zerlegen. */
export function parseInput(text: string, stores: StoreLite[]): ParsedEntry[] {
  const entries: ParsedEntry[] = [];
  let carried: string | null = null;

  for (const segment of splitInput(text)) {
    const match = detectStore(segment, stores);
    const raw = match ? match.rest : segment;
    const term = normalizeTerm(raw);
    if (!term) continue;

    if (match?.kind === "prefix") carried = match.store.id;

    entries.push({
      name: displayName(raw),
      term,
      storeId: match ? match.store.id : null,
      hintStoreId: match ? null : carried,
    });
  }
  return entries;
}

/**
 * Einfache Singular/Plural-Varianten, damit "Banane" auch "bananen" findet.
 * Reihenfolge = Priorität (exakter Begriff zuerst).
 */
export function termVariants(term: string): string[] {
  const v = new Set<string>([term]);
  for (const suffix of ["en", "n", "e", "s", "er"]) {
    if (term.endsWith(suffix) && term.length - suffix.length >= 3) {
      v.add(term.slice(0, -suffix.length));
    }
  }
  for (const suffix of ["n", "en", "e", "s"]) v.add(term + suffix);
  return [...v];
}
