/**
 * Alexa-Skill-Endpoint (HTTPS, "Provision your own"):
 * Alexa schickt die Anfragen direkt hierher – kein AWS/Lambda nötig.
 *
 * Jede Anfrage wird geprüft, wie Amazon es für HTTPS-Endpoints verlangt:
 *  1. SignatureCertChainUrl zeigt auf https://s3.amazonaws.com/echo.api/…
 *  2. Zertifikat ist gültig und für echo-api.amazon.com ausgestellt
 *  3. Signature-256 (RSA-SHA256 über den rohen Body) passt zum Zertifikat
 *  4. Zeitstempel höchstens 150 Sekunden alt
 *  5. applicationId = eigene Skill-ID (ALEXA_SKILL_ID)
 */
import { X509Certificate, verify as verifySignature } from "node:crypto";
import { Buffer } from "node:buffer";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ingestText } from "./ingest.ts";

const MAX_BODY_BYTES = 100_000;
const MAX_AGE_MS = 150_000;
const CERT_CACHE_MS = 60 * 60 * 1000;

export type AlexaDeps = {
  /** Eigene Skill-ID (amzn1.ask.skill.…) */
  skillId: string | undefined;
  client: () => SupabaseClient;
  /** Austauschbar für Tests */
  ingest?: (sb: SupabaseClient, text: string) => Promise<{ speech: string }>;
  fetchCertChain?: (url: string) => Promise<string>;
  now?: () => number;
};

type AlexaBody = {
  context?: { System?: { application?: { applicationId?: string } } };
  session?: { application?: { applicationId?: string } };
  request?: {
    type?: string;
    timestamp?: string;
    intent?: { name?: string; slots?: Record<string, { value?: string }> };
  };
};

export class VerificationError extends Error {}

// ------------------------------------------------------------ Prüfungen

export function isValidCertUrl(raw: string | null): boolean {
  if (!raw) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.hostname.toLowerCase() === "s3.amazonaws.com" &&
    (url.port === "" || url.port === "443") &&
    url.pathname.startsWith("/echo.api/")
  );
}

const certCache = new Map<string, { pem: string; at: number }>();

async function defaultFetchCertChain(url: string): Promise<string> {
  const hit = certCache.get(url);
  if (hit && Date.now() - hit.at < CERT_CACHE_MS) return hit.pem;
  const res = await fetch(url);
  if (!res.ok) throw new VerificationError(`Zertifikat nicht ladbar (${res.status})`);
  const pem = await res.text();
  certCache.set(url, { pem, at: Date.now() });
  return pem;
}

function firstCertificate(pemChain: string): X509Certificate {
  const m = pemChain.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/);
  if (!m) throw new VerificationError("Kein Zertifikat in der Kette");
  return new X509Certificate(m[0]);
}

const ALEXA_HOST = "echo-api.amazon.com";

function safe<T>(fn: () => T): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

type CertLike = Pick<X509Certificate, "subjectAltName" | "subject"> & {
  checkHost?: (name: string) => string | undefined;
};

/**
 * Ist das Zertifikat für echo-api.amazon.com ausgestellt?
 * Deno (Supabase) liefert subjectAltName nicht immer – daher mehrere Wege:
 * 1. subjectAltName enthält DNS:echo-api.amazon.com
 * 2. checkHost("echo-api.amazon.com") bestätigt den Namen
 * 3. Notfalls: Subject-CN ist exakt echo-api.amazon.com
 * (Vertrauensanker bleibt die erzwungene Herkunft s3.amazonaws.com/echo.api/.)
 */
export function certCoversAlexaHost(cert: CertLike): boolean {
  const san = safe(() => cert.subjectAltName);
  if (typeof san === "string" && san.split(/,\s*/).includes(`DNS:${ALEXA_HOST}`)) return true;

  const host = safe(() => cert.checkHost?.(ALEXA_HOST));
  if (host === ALEXA_HOST) return true;

  // Nur wenn kein SAN lesbar war – sonst entscheidet der SAN
  if (typeof san !== "string" || san === "") {
    const subject = safe(() => cert.subject);
    if (typeof subject === "string" && subject.split(/\n|,\s*/).some((p) => p.trim() === `CN=${ALEXA_HOST}`)) {
      return true;
    }
  }
  return false;
}

export async function verifyAlexaRequest(
  headers: Headers,
  rawBody: Uint8Array,
  body: AlexaBody,
  deps: AlexaDeps
): Promise<void> {
  const now = deps.now?.() ?? Date.now();

  // 5. Skill-ID (billig, zuerst)
  const appId =
    body.context?.System?.application?.applicationId ?? body.session?.application?.applicationId;
  if (!deps.skillId || appId !== deps.skillId) throw new VerificationError("Falsche Skill-ID");

  // 4. Zeitstempel
  const ts = Date.parse(body.request?.timestamp ?? "");
  if (!Number.isFinite(ts) || Math.abs(now - ts) > MAX_AGE_MS) {
    throw new VerificationError("Zeitstempel ungültig oder zu alt");
  }

  // 1. Zertifikats-URL
  const certUrl = headers.get("signaturecertchainurl");
  if (!isValidCertUrl(certUrl)) throw new VerificationError("Ungültige SignatureCertChainUrl");

  // 2. Zertifikat
  const cert = firstCertificate(await (deps.fetchCertChain ?? defaultFetchCertChain)(certUrl!));
  const validFrom = Date.parse(cert.validFrom);
  const validTo = Date.parse(cert.validTo);
  if (!(now >= validFrom && now <= validTo)) throw new VerificationError("Zertifikat abgelaufen");
  if (!certCoversAlexaHost(cert)) {
    throw new VerificationError(
      `Zertifikat nicht für echo-api.amazon.com (SAN=${safe(() => cert.subjectAltName)}, subject=${safe(() => cert.subject)})`
    );
  }

  // 3. Signatur
  const sig = headers.get("signature-256");
  if (!sig) throw new VerificationError("Signature-256 fehlt");
  const ok = verifySignature("sha256", rawBody, cert.publicKey, Buffer.from(sig, "base64"));
  if (!ok) throw new VerificationError("Signatur ungültig");
}

// ------------------------------------------------------------ Antworten

type Speech = { text: string; end?: boolean; reprompt?: string; directives?: unknown[] };

function alexaResponse({ text, end = true, reprompt, directives }: Speech): Response {
  const response: Record<string, unknown> = {
    outputSpeech: { type: "PlainText", text },
    shouldEndSession: end,
  };
  if (reprompt) response.reprompt = { outputSpeech: { type: "PlainText", text: reprompt } };
  if (directives) response.directives = directives;
  return new Response(JSON.stringify({ version: "1.0", response }), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });

const HELP =
  "Sag zum Beispiel: setze Milch und Bananen auf die Liste. Oder mit Laden: füge dm Zahnpasta hinzu.";

export async function handleAlexa(req: Request, deps: AlexaDeps): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  if (!deps.skillId) return json({ error: "ALEXA_SKILL_ID nicht gesetzt" }, 500);

  const raw = new Uint8Array(await req.arrayBuffer());
  if (raw.byteLength > MAX_BODY_BYTES) return json({ error: "zu groß" }, 413);

  let body: AlexaBody;
  try {
    body = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  try {
    await verifyAlexaRequest(req.headers, raw, body, deps);
  } catch (err) {
    console.warn("alexa: Anfrage abgelehnt:", err instanceof Error ? err.message : err);
    return json({ error: "verification failed" }, 400);
  }

  const request = body.request ?? {};
  switch (request.type) {
    case "LaunchRequest":
      // Direkt in AddItemsIntent springen und auf den Artikel warten: so reicht als
      // Antwort "Milch und Brot" ohne "füge … hinzu" (z. B. nach einer Routine).
      return alexaResponse({
        text: "Was soll auf die Einkaufsliste?",
        reprompt: "Sag zum Beispiel: Milch, Klopapier und Bananen.",
        end: false,
        directives: [
          {
            type: "Dialog.ElicitSlot",
            slotToElicit: "Artikel",
            updatedIntent: {
              name: "AddItemsIntent",
              confirmationStatus: "NONE",
              slots: { Artikel: { name: "Artikel", confirmationStatus: "NONE" } },
            },
          },
        ],
      });

    case "SessionEndedRequest":
      return new Response(JSON.stringify({ version: "1.0", response: {} }), {
        headers: { "Content-Type": "application/json" },
      });

    case "IntentRequest":
      break;

    default:
      return alexaResponse({ text: "Okay." });
  }

  const intent = request.intent?.name;
  if (intent === "AddItemsIntent") {
    const text = request.intent?.slots?.Artikel?.value?.trim();
    if (!text) {
      return alexaResponse({
        text: "Was soll auf die Liste?",
        reprompt: "Sag zum Beispiel: Milch und Bananen.",
        end: false,
        directives: [
          { type: "Dialog.ElicitSlot", slotToElicit: "Artikel", updatedIntent: request.intent },
        ],
      });
    }
    try {
      const ingest = deps.ingest ?? ((sb, t) => ingestText(sb, t, { source: "alexa" }));
      const result = await ingest(deps.client(), text.slice(0, 2000));
      return alexaResponse({ text: result.speech || "Erledigt." });
    } catch (err) {
      console.error("alexa: ingest", err);
      return alexaResponse({ text: "Die Einkaufsliste ist gerade nicht erreichbar. Bitte versuch es später noch einmal." });
    }
  }
  if (intent === "AMAZON.HelpIntent") return alexaResponse({ text: HELP, reprompt: HELP, end: false });
  if (intent === "AMAZON.FallbackIntent") {
    return alexaResponse({
      text: "Das habe ich nicht verstanden. Sag zum Beispiel: setze Milch auf die Liste.",
      reprompt: "Was soll auf die Liste?",
      end: false,
    });
  }
  // Stop, Cancel, NavigateHome und alles andere
  return alexaResponse({ text: "Okay." });
}
