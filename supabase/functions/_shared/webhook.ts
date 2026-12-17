import type { SupabaseClient } from "@supabase/supabase-js";
import { ingestText, type IngestResult } from "./ingest.ts";

const MAX_TEXT_LENGTH = 2000;

export type WebhookDeps = {
  /** ALEXA_WEBHOOK_SECRET */
  secret: string | undefined;
  /** Liefert einen Supabase-Client mit service_role */
  client: () => SupabaseClient;
  /** Austauschbar für Tests */
  ingest?: (sb: SupabaseClient, text: string) => Promise<IngestResult>;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });

/** Zeitkonstanter Vergleich (verrät nicht, wie viele Zeichen stimmen). */
function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < eb.length; i++) diff |= (ea[i] ?? 0) ^ eb[i];
  return diff === 0;
}

function authorized(req: Request, secret: string | undefined): boolean {
  if (!secret || secret.length < 16) return false;
  const header =
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    req.headers.get("x-webhook-secret") ??
    "";
  return safeEqual(header, secret);
}

/**
 * POST { "text": "Milch, Klopapier und Bananen" }  oder  { "items": [...] }
 * Header: Authorization: Bearer <ALEXA_WEBHOOK_SECRET>
 * Antwort: { ok, speech, added, duplicates, unsorted }
 */
export async function handleWebhook(req: Request, deps: WebhookDeps): Promise<Response> {
  if (req.method === "GET") return json({ ok: true, hint: "POST { text } mit Bearer-Token" });
  if (req.method !== "POST") return json({ ok: false, error: "method not allowed" }, 405);
  if (!authorized(req, deps.secret)) return json({ ok: false, error: "unauthorized" }, 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "invalid json" }, 400);
  }

  const { text, items } = (body ?? {}) as { text?: unknown; items?: unknown };
  const input =
    typeof text === "string"
      ? text
      : Array.isArray(items)
        ? items.filter((i): i is string => typeof i === "string").join("\n")
        : "";

  if (!input.trim()) return json({ ok: false, error: "text fehlt" }, 400);
  if (input.length > MAX_TEXT_LENGTH) return json({ ok: false, error: "text zu lang" }, 413);

  try {
    const ingest = deps.ingest ?? ((sb, t) => ingestText(sb, t, { source: "alexa" }));
    const result = await ingest(deps.client(), input);
    return json({
      ok: true,
      speech: result.speech,
      added: result.added.map(({ name, store_id, category_id, known }) => ({
        name,
        store_id,
        category_id,
        known,
      })),
      duplicates: result.duplicates,
      unsorted: result.unsorted,
    });
  } catch (err) {
    console.error("alexa-webhook", err);
    return json({ ok: false, error: "db error", speech: "Das hat leider nicht geklappt." }, 500);
  }
}
