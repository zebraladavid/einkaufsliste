import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ingestText } from "@/lib/ingest";
import { supabaseAdmin } from "@/lib/supabase-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TEXT_LENGTH = 2000;

function authorized(req: NextRequest): boolean {
  const secret = process.env.ALEXA_WEBHOOK_SECRET;
  if (!secret || secret.length < 16) return false;
  const header =
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    req.headers.get("x-webhook-secret") ??
    "";
  const a = Buffer.from(header);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * POST /api/alexa-webhook
 * Header: Authorization: Bearer <ALEXA_WEBHOOK_SECRET>
 * Body:   { "text": "Milch, Klopapier und Bananen" }
 *     or  { "items": ["Milch", "dm Zahnpasta"] }
 * Antwort: { ok, speech, added, duplicates, unsorted }
 */
export async function POST(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 });
  }

  const { text, items } = (body ?? {}) as { text?: unknown; items?: unknown };
  const input =
    typeof text === "string"
      ? text
      : Array.isArray(items)
        ? items.filter((i): i is string => typeof i === "string").join("\n")
        : "";

  if (!input.trim()) {
    return NextResponse.json({ ok: false, error: "text fehlt" }, { status: 400 });
  }
  if (input.length > MAX_TEXT_LENGTH) {
    return NextResponse.json({ ok: false, error: "text zu lang" }, { status: 413 });
  }

  try {
    const result = await ingestText(supabaseAdmin(), input, { source: "alexa" });
    return NextResponse.json({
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
    return NextResponse.json(
      { ok: false, error: "db error", speech: "Das hat leider nicht geklappt." },
      { status: 500 }
    );
  }
}

export function GET() {
  return NextResponse.json({ ok: true, hint: "POST { text } mit Bearer-Token" });
}
