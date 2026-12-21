import { execFileSync } from "node:child_process";
import { createPrivateKey, sign } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { certCoversAlexaHost, handleAlexa, isValidCertUrl, type AlexaDeps } from "../supabase/functions/_shared/alexa.ts";

const SKILL_ID = "amzn1.ask.skill.test-1234";
const CERT_URL = "https://s3.amazonaws.com/echo.api/echo-api-cert-12.pem";
// Aktuelle Zeit: die Testzertifikate werden ab "jetzt" gültig erzeugt
const NOW = Date.now();

let dir: string;
let goodCert: string;
let goodKey: string;
let wrongSanCert: string;
let wrongSanKey: string;

/** Selbstsigniertes Testzertifikat erzeugen (gültig ±1 Jahr um jetzt). */
function makeCert(name: string, san: string) {
  const key = join(dir, `${name}.key`);
  const crt = join(dir, `${name}.pem`);
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", crt,
    "-days", "3650", "-subj", `/CN=${san}`, "-addext", `subjectAltName=DNS:${san}`,
  ], { stdio: "ignore" });
  return { cert: readFileSync(crt, "utf8"), key: readFileSync(key, "utf8") };
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "alexa-test-"));
  ({ cert: goodCert, key: goodKey } = makeCert("good", "echo-api.amazon.com"));
  ({ cert: wrongSanCert, key: wrongSanKey } = makeCert("wrong", "evil.example.com"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function alexaBody(request: Record<string, unknown>, appId = SKILL_ID) {
  return {
    version: "1.0",
    context: { System: { application: { applicationId: appId } } },
    request: { requestId: "r1", timestamp: new Date(NOW).toISOString(), locale: "de-DE", ...request },
  };
}

function signedRequest(
  body: unknown,
  opts: { key?: string; certUrl?: string; tamper?: boolean } = {}
) {
  const raw = JSON.stringify(body);
  const signature = sign("sha256", Buffer.from(raw), createPrivateKey(opts.key ?? goodKey)).toString("base64");
  return new Request("https://x/functions/v1/alexa", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      SignatureCertChainUrl: opts.certUrl ?? CERT_URL,
      "Signature-256": signature,
    },
    body: opts.tamper ? raw.replace("Milch", "Bier") : raw,
  });
}

function deps(overrides: Partial<AlexaDeps> = {}): AlexaDeps & { ingest: ReturnType<typeof vi.fn> } {
  const ingest = vi.fn(async (_sb: SupabaseClient, text: string) => ({ speech: `Okay, ${text} für Lidl.` }));
  return {
    skillId: SKILL_ID,
    client: () => ({}) as SupabaseClient,
    ingest,
    fetchCertChain: async () => goodCert,
    now: () => NOW,
    ...overrides,
  } as AlexaDeps & { ingest: ReturnType<typeof vi.fn> };
}

const addItems = (value?: string) =>
  alexaBody({ type: "IntentRequest", intent: { name: "AddItemsIntent", slots: { Artikel: { name: "Artikel", value } } } });

describe("isValidCertUrl", () => {
  it.each([
    ["https://s3.amazonaws.com/echo.api/echo-api-cert.pem", true],
    ["https://s3.amazonaws.com:443/echo.api/echo-api-cert.pem", true],
    ["https://S3.AMAZONAWS.COM/echo.api/x.pem", true],
    ["https://s3.amazonaws.com/echo.api/../evil/x.pem", false],
    ["http://s3.amazonaws.com/echo.api/x.pem", false],
    ["https://s3.amazonaws.com/EcHo.aPi/x.pem", false],
    ["https://s3.amazonaws.com:563/echo.api/x.pem", false],
    ["https://evil.com/echo.api/x.pem", false],
    [null, false],
  ])("%s -> %s", (url, ok) => {
    expect(isValidCertUrl(url)).toBe(ok);
  });
});

describe("certCoversAlexaHost (Deno-Varianten)", () => {
  const throws = () => { throw new Error("not implemented"); };
  it("SAN passt", () => {
    expect(certCoversAlexaHost({ subjectAltName: "DNS:echo-api.amazon.com", subject: "" })).toBe(true);
  });
  it("SAN fehlt (Deno), checkHost bestätigt", () => {
    expect(certCoversAlexaHost({ subjectAltName: undefined, subject: "", checkHost: () => "echo-api.amazon.com" })).toBe(true);
  });
  it("SAN wirft (Deno), Subject-CN passt", () => {
    const cert = { subject: "CN=echo-api.amazon.com", checkHost: throws } as never;
    Object.defineProperty(cert, "subjectAltName", { get: throws });
    expect(certCoversAlexaHost(cert)).toBe(true);
  });
  it("SAN vorhanden aber fremd – CN rettet nicht", () => {
    expect(certCoversAlexaHost({ subjectAltName: "DNS:evil.com", subject: "CN=echo-api.amazon.com" })).toBe(false);
  });
  it("nichts passt", () => {
    expect(certCoversAlexaHost({ subjectAltName: undefined, subject: "CN=evil.com\nO=Amazon" })).toBe(false);
    expect(certCoversAlexaHost({ subjectAltName: undefined, subject: "CN=echo-api.amazon.com.evil.com" })).toBe(false);
  });
});

describe("handleAlexa – Prüfung", () => {
  it("akzeptiert korrekt signierte Anfrage und trägt Artikel ein", async () => {
    const d = deps();
    const res = await handleAlexa(signedRequest(addItems("Milch und Bananen")), d);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.response.outputSpeech.text).toBe("Okay, Milch und Bananen für Lidl.");
    expect(json.response.shouldEndSession).toBe(true);
    expect(d.ingest).toHaveBeenCalledWith(expect.anything(), "Milch und Bananen");
  });

  it("lehnt veränderten Body ab (Signatur passt nicht)", async () => {
    const d = deps();
    const res = await handleAlexa(signedRequest(addItems("Milch"), { tamper: true }), d);
    expect(res.status).toBe(400);
    expect(d.ingest).not.toHaveBeenCalled();
  });

  it("lehnt Signatur mit fremdem Schlüssel ab", async () => {
    const res = await handleAlexa(signedRequest(addItems("Milch"), { key: wrongSanKey }), deps());
    expect(res.status).toBe(400);
  });

  it("lehnt Zertifikat ohne echo-api.amazon.com ab", async () => {
    const res = await handleAlexa(
      signedRequest(addItems("Milch"), { key: wrongSanKey }),
      deps({ fetchCertChain: async () => wrongSanCert })
    );
    expect(res.status).toBe(400);
  });

  it("lehnt fremde Zertifikats-URL ab, ohne sie zu laden", async () => {
    const fetchCertChain = vi.fn(async () => goodCert);
    const res = await handleAlexa(
      signedRequest(addItems("Milch"), { certUrl: "https://evil.com/echo.api/c.pem" }),
      deps({ fetchCertChain })
    );
    expect(res.status).toBe(400);
    expect(fetchCertChain).not.toHaveBeenCalled();
  });

  it("lehnt fremde Skill-ID ab", async () => {
    const body = alexaBody({ type: "LaunchRequest" }, "amzn1.ask.skill.someone-else");
    expect((await handleAlexa(signedRequest(body), deps())).status).toBe(400);
  });

  it("lehnt alte Anfragen ab (Replay)", async () => {
    const res = await handleAlexa(signedRequest(addItems("Milch")), deps({ now: () => NOW + 151_000 }));
    expect(res.status).toBe(400);
  });

  it("lehnt ab, wenn Signature-256 fehlt", async () => {
    const req = signedRequest(addItems("Milch"));
    req.headers.delete("Signature-256");
    expect((await handleAlexa(req, deps())).status).toBe(400);
  });

  it("verweigert den Betrieb ohne konfigurierte Skill-ID", async () => {
    expect((await handleAlexa(signedRequest(addItems("Milch")), deps({ skillId: undefined }))).status).toBe(500);
  });
});

describe("handleAlexa – Dialog", () => {
  it("LaunchRequest fragt nach Artikeln und hält die Sitzung offen", async () => {
    const json = await (await handleAlexa(signedRequest(alexaBody({ type: "LaunchRequest" })), deps())).json();
    expect(json.response.outputSpeech.text).toBe("Was brauchst du?");
    expect(json.response.shouldEndSession).toBe(false);
    expect(json.response.directives[0]).toMatchObject({
      type: "Dialog.ElicitSlot",
      slotToElicit: "Artikel",
      updatedIntent: { name: "AddItemsIntent" },
    });
  });

  it("fragt nach, wenn der Artikel-Slot leer ist", async () => {
    const d = deps();
    const json = await (await handleAlexa(signedRequest(addItems(undefined)), d)).json();
    expect(json.response.directives[0]).toMatchObject({ type: "Dialog.ElicitSlot", slotToElicit: "Artikel" });
    expect(d.ingest).not.toHaveBeenCalled();
  });

  it("antwortet freundlich, wenn die Datenbank nicht erreichbar ist", async () => {
    const json = await (
      await handleAlexa(signedRequest(addItems("Milch")), deps({ ingest: async () => { throw new Error("down"); } }))
    ).json();
    expect(json.response.outputSpeech.text).toMatch(/nicht erreichbar/);
  });

  it("Stop beendet mit 'Okay.'", async () => {
    const body = alexaBody({ type: "IntentRequest", intent: { name: "AMAZON.StopIntent" } });
    const json = await (await handleAlexa(signedRequest(body), deps())).json();
    expect(json.response).toMatchObject({ outputSpeech: { text: "Okay." }, shouldEndSession: true });
  });
});
