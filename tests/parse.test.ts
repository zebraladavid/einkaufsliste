import { describe, expect, it } from "vitest";
import { detectStore, normalizeTerm, parseInput, splitInput } from "../supabase/functions/_shared/parse.ts";
import { buildSpeech, resolveEntries, type MappingLite } from "../supabase/functions/_shared/resolve.ts";

const stores = [
  { id: "lidl", name: "Lidl", aliases: ["lidl"] },
  { id: "ec", name: "E-Center", aliases: ["e-center", "e center", "ecenter", "edeka"] },
  { id: "dm", name: "dm", aliases: ["dm", "d m"] },
];

const mappings: MappingLite[] = [
  { term: "milch", store_id: "lidl", category_id: "kuehl" },
  { term: "bananen", store_id: "lidl", category_id: "obst" },
  { term: "klopapier", store_id: "dm", category_id: "papier" },
  { term: "käse", store_id: "lidl", category_id: "kuehl" },
];

describe("splitInput", () => {
  it("splittet an Kommas und 'und'", () => {
    expect(splitInput("Milch, Klopapier und Bananen")).toEqual(["Milch", "Klopapier", "Bananen"]);
  });
  it("versteht eingefügte Listen mit Aufzählungszeichen", () => {
    expect(splitInput("• Milch\n- Brot\n[ ] Eier\n1. Butter")).toEqual([
      "Milch",
      "Brot",
      "Eier",
      "Butter",
    ]);
  });
  it("splittet nicht innerhalb von Wörtern", () => {
    expect(splitInput("Hundefutter und Kundenkarte")).toEqual(["Hundefutter", "Kundenkarte"]);
  });
});

describe("normalizeTerm", () => {
  it.each([
    ["Milch", "milch"],
    ["2 Liter Milch", "milch"],
    ["noch eine Gurke bitte", "gurke"],
    ["zwei Packungen Nudeln", "nudeln"],
    ["3x Joghurt", "joghurt"],
    ["Eis", "eis"],
    ["500 g Hackfleisch", "hackfleisch"],
    ["Gouda.", "gouda"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeTerm(input)).toBe(expected);
  });
});

describe("detectStore", () => {
  it.each([
    ["dm Zahnpasta", "dm", "Zahnpasta"],
    ["Lidl Käse", "lidl", "Käse"],
    ["D. M. Zahnpasta", "dm", "Zahnpasta"],
    ["E-Center: Aufschnitt", "ec", "Aufschnitt"],
    ["e center Aufschnitt", "ec", "Aufschnitt"],
    ["bei Lidl Butter", "lidl", "Butter"],
    ["Käse bei Lidl", "lidl", "Käse"],
    ["Duschgel vom dm", "dm", "Duschgel"],
  ])("%s", (input, storeId, rest) => {
    const m = detectStore(input, stores);
    expect(m?.store.id).toBe(storeId);
    expect(m?.rest).toBe(rest);
  });

  it("erkennt keine Läden in normalen Wörtern", () => {
    expect(detectStore("Dmitri Kekse", stores)).toBeNull();
    expect(detectStore("Milch", stores)).toBeNull();
  });
});

describe("parseInput + resolveEntries", () => {
  it("ordnet bekannte Artikel zu, unbekannte landen in Unsortiert", () => {
    const parsed = parseInput("Milch, Klopapier und Bananen und Kerzen", stores);
    const { items } = resolveEntries(parsed, mappings);
    expect(items.map((i) => [i.name, i.store_id, i.category_id, i.known])).toEqual([
      ["Milch", "lidl", "kuehl", true],
      ["Klopapier", "dm", "papier", true],
      ["Bananen", "lidl", "obst", true],
      ["Kerzen", null, null, false],
    ]);
  });

  it("Präfix überschreibt das Wörterbuch, Kategorie nur wenn Laden passt", () => {
    const { items } = resolveEntries(parseInput("E-Center Milch", stores), mappings);
    expect(items[0]).toMatchObject({ name: "Milch", store_id: "ec", category_id: null });
  });

  it("Präfix gilt als Hinweis für folgende unbekannte Artikel", () => {
    const { items } = resolveEntries(parseInput("dm Zahnpasta und Duschgel und Milch", stores), mappings);
    expect(items.map((i) => i.store_id)).toEqual(["dm", "dm", "lidl"]);
  });

  it("findet Singular/Plural-Varianten", () => {
    const { items } = resolveEntries(parseInput("Banane", stores), mappings);
    expect(items[0]).toMatchObject({ store_id: "lidl", term: "bananen", known: true });
  });

  it("nutzt defaultStoreId für unbekannte Artikel", () => {
    const { items } = resolveEntries(parseInput("Kerzen", stores), mappings, { defaultStoreId: "dm" });
    expect(items[0].store_id).toBe("dm");
  });

  it("überspringt Duplikate", () => {
    const { items, duplicates } = resolveEntries(parseInput("Milch, milch, Brot", stores), mappings, {
      activeTerms: ["brot"],
    });
    expect(items.map((i) => i.name)).toEqual(["Milch"]);
    expect(duplicates).toEqual(["milch", "Brot"].map((s) => s.charAt(0).toUpperCase() + s.slice(1)));
  });
});

describe("Trennung ohne „und“ per Wörterbuch", () => {
  const dict: MappingLite[] = [
    ...mappings,
    { term: "brot", store_id: "ec", category_id: "brot" },
    { term: "rote paprika", store_id: "lidl", category_id: "obst" },
  ];
  const names = (text: string) =>
    resolveEntries(parseInput(text, stores), dict).items.map((i) => [i.name, i.store_id]);

  it("trennt, wenn jedes Wort ein bekannter Artikel ist", () => {
    expect(names("Milch Brot Käse Klopapier")).toEqual([
      ["Milch", "lidl"],
      ["Brot", "ec"],
      ["Käse", "lidl"],
      ["Klopapier", "dm"],
    ]);
  });

  it("erkennt Plural und mehrwortige Wörterbuch-Einträge", () => {
    expect(names("Banane rote Paprika Milch")).toEqual([
      ["Banane", "lidl"],
      ["Rote Paprika", "lidl"],
      ["Milch", "lidl"],
    ]);
  });

  it("trennt nicht, wenn ein Wort unbekannt ist", () => {
    expect(names("Milch Schokolade")).toEqual([["Milch Schokolade", null]]);
    expect(names("frischer Schnittlauch")).toEqual([["Frischer Schnittlauch", null]]);
  });

  it("trennt nicht, wenn der ganze Begriff selbst bekannt ist", () => {
    expect(names("rote Paprika")).toEqual([["Rote Paprika", "lidl"]]);
  });

  it("Laden-Präfix gilt für alle getrennten Artikel", () => {
    expect(names("dm Klopapier Milch")).toEqual([
      ["Klopapier", "dm"],
      ["Milch", "dm"],
    ]);
  });

  it("Mengenangaben verhindern die Trennung nicht, bleiben aber am ersten Artikel", () => {
    expect(names("2 Liter Milch Brot")).toEqual([
      ["2 Liter Milch", "lidl"],
      ["Brot", "ec"],
    ]);
  });

  it("Doppelte nach der Trennung werden übersprungen", () => {
    const r = resolveEntries(parseInput("Milch Brot", stores), dict, { activeTerms: ["milch"] });
    expect(r.items.map((i) => i.name)).toEqual(["Brot"]);
    expect(r.duplicates).toEqual(["Milch"]);
  });
});

describe("buildSpeech", () => {
  it("fasst nach Laden zusammen", () => {
    const { items } = resolveEntries(parseInput("Milch, Klopapier und Bananen und Kerzen", stores), mappings);
    expect(buildSpeech(items, [], stores)).toBe(
      "Okay, Milch und Bananen für Lidl, Klopapier für dm. Kerzen ist neu und liegt unter Unsortiert."
    );
  });
});
