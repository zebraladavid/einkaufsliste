import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { handleWebhook } from "../supabase/functions/_shared/webhook.ts";

const SECRET = "0123456789abcdef0123";
const client = () => ({}) as SupabaseClient;
const ingest = vi.fn(async (_sb: SupabaseClient, text: string) => ({
  added: [{ name: text, term: text.toLowerCase(), store_id: "lidl", category_id: null, known: true }],
  duplicates: [],
  unsorted: 0,
  speech: `Okay, ${text} für Lidl.`,
}));

const post = (body: unknown, auth?: string) =>
  new Request("https://x/functions/v1/alexa-webhook", {
    method: "POST",
    headers: auth ? { Authorization: `Bearer ${auth}` } : {},
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("handleWebhook", () => {
  it("lehnt fehlendes oder falsches Token ab", async () => {
    expect((await handleWebhook(post({ text: "Milch" }), { secret: SECRET, client, ingest })).status).toBe(401);
    expect((await handleWebhook(post({ text: "Milch" }, "x".repeat(20)), { secret: SECRET, client, ingest })).status).toBe(401);
  });

  it("lehnt zu kurze Server-Secrets ab", async () => {
    const res = await handleWebhook(post({ text: "Milch" }, "kurz"), { secret: "kurz", client, ingest });
    expect(res.status).toBe(401);
  });

  it("validiert den Body", async () => {
    expect((await handleWebhook(post("kein json", SECRET), { secret: SECRET, client, ingest })).status).toBe(400);
    expect((await handleWebhook(post({ text: " " }, SECRET), { secret: SECRET, client, ingest })).status).toBe(400);
    expect((await handleWebhook(post({ text: "a".repeat(2001) }, SECRET), { secret: SECRET, client, ingest })).status).toBe(413);
  });

  it("verarbeitet text und items", async () => {
    const res = await handleWebhook(post({ text: "Milch" }, SECRET), { secret: SECRET, client, ingest });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, speech: "Okay, Milch für Lidl." });

    await handleWebhook(post({ items: ["Milch", 3, "Brot"] }, SECRET), { secret: SECRET, client, ingest });
    expect(ingest).toHaveBeenLastCalledWith(expect.anything(), "Milch\nBrot");
  });

  it("liefert 500 mit Sprachantwort bei DB-Fehler", async () => {
    const res = await handleWebhook(post({ text: "Milch" }, SECRET), {
      secret: SECRET,
      client,
      ingest: async () => { throw new Error("db down"); },
    });
    expect(res.status).toBe(500);
    expect((await res.json()).speech).toMatch(/nicht geklappt/);
  });
});
