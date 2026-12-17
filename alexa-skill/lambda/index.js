/**
 * Alexa-Hosted Skill (Node.js) – schickt gesprochene Artikel an den Webhook
 * der Einkaufslisten-App.
 *
 * Konfiguration: WEBHOOK_URL und WEBHOOK_SECRET unten eintragen
 * (Alexa-Hosted Skills haben keine Umgebungsvariablen in der Console).
 * Das Token muss identisch mit ALEXA_WEBHOOK_SECRET der Supabase Edge Function sein.
 */
const Alexa = require("ask-sdk-core");
const https = require("https");

const WEBHOOK_URL = "https://DEIN-PROJECT-REF.supabase.co/functions/v1/alexa-webhook";
const WEBHOOK_SECRET = "HIER-DASSELBE-TOKEN-WIE-IN-SUPABASE";

function postToWebhook(text) {
  const body = JSON.stringify({ text });
  const url = new URL(WEBHOOK_URL);
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        method: "POST",
        hostname: url.hostname,
        path: url.pathname + url.search,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
          Authorization: `Bearer ${WEBHOOK_SECRET}`,
        },
        timeout: 6000, // Alexa wartet max. ~8 Sekunden
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            const json = JSON.parse(data);
            if (res.statusCode >= 200 && res.statusCode < 300) resolve(json);
            else reject(new Error(`HTTP ${res.statusCode}: ${json.error || data}`));
          } catch (e) {
            reject(new Error(`Ungültige Antwort (HTTP ${res.statusCode})`));
          }
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("Timeout")));
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

const LaunchRequestHandler = {
  canHandle(handlerInput) {
    return Alexa.getRequestType(handlerInput.requestEnvelope) === "LaunchRequest";
  },
  handle(handlerInput) {
    return handlerInput.responseBuilder
      .speak("Was soll auf die Einkaufsliste?")
      .reprompt("Sag zum Beispiel: Milch, Klopapier und Bananen.")
      .getResponse();
  },
};

const AddItemsIntentHandler = {
  canHandle(handlerInput) {
    return (
      Alexa.getRequestType(handlerInput.requestEnvelope) === "IntentRequest" &&
      Alexa.getIntentName(handlerInput.requestEnvelope) === "AddItemsIntent"
    );
  },
  async handle(handlerInput) {
    const text = Alexa.getSlotValue(handlerInput.requestEnvelope, "Artikel");
    if (!text) {
      return handlerInput.responseBuilder
        .speak("Welche Artikel soll ich hinzufügen?")
        .reprompt("Sag zum Beispiel: Milch und Bananen.")
        .addElicitSlotDirective("Artikel")
        .getResponse();
    }
    try {
      const result = await postToWebhook(text);
      return handlerInput.responseBuilder
        .speak(result.speech || "Erledigt.")
        .withShouldEndSession(true)
        .getResponse();
    } catch (err) {
      console.error("Webhook-Fehler:", err);
      return handlerInput.responseBuilder
        .speak("Die Einkaufsliste ist gerade nicht erreichbar. Bitte versuch es später noch einmal.")
        .withShouldEndSession(true)
        .getResponse();
    }
  },
};

const HelpIntentHandler = {
  canHandle(handlerInput) {
    return (
      Alexa.getRequestType(handlerInput.requestEnvelope) === "IntentRequest" &&
      Alexa.getIntentName(handlerInput.requestEnvelope) === "AMAZON.HelpIntent"
    );
  },
  handle(handlerInput) {
    const speech =
      "Sag zum Beispiel: setze Milch und Bananen auf die Liste. Oder mit Laden: füge dm Zahnpasta hinzu.";
    return handlerInput.responseBuilder.speak(speech).reprompt(speech).getResponse();
  },
};

const CancelAndStopIntentHandler = {
  canHandle(handlerInput) {
    return (
      Alexa.getRequestType(handlerInput.requestEnvelope) === "IntentRequest" &&
      ["AMAZON.CancelIntent", "AMAZON.StopIntent", "AMAZON.NavigateHomeIntent"].includes(
        Alexa.getIntentName(handlerInput.requestEnvelope)
      )
    );
  },
  handle(handlerInput) {
    return handlerInput.responseBuilder.speak("Okay.").getResponse();
  },
};

const FallbackIntentHandler = {
  canHandle(handlerInput) {
    return (
      Alexa.getRequestType(handlerInput.requestEnvelope) === "IntentRequest" &&
      Alexa.getIntentName(handlerInput.requestEnvelope) === "AMAZON.FallbackIntent"
    );
  },
  handle(handlerInput) {
    return handlerInput.responseBuilder
      .speak("Das habe ich nicht verstanden. Sag zum Beispiel: setze Milch auf die Liste.")
      .reprompt("Was soll auf die Liste?")
      .getResponse();
  },
};

const SessionEndedRequestHandler = {
  canHandle(handlerInput) {
    return Alexa.getRequestType(handlerInput.requestEnvelope) === "SessionEndedRequest";
  },
  handle(handlerInput) {
    return handlerInput.responseBuilder.getResponse();
  },
};

const ErrorHandler = {
  canHandle() {
    return true;
  },
  handle(handlerInput, error) {
    console.error("Fehler:", error);
    return handlerInput.responseBuilder
      .speak("Da ist etwas schiefgelaufen. Bitte versuch es noch einmal.")
      .reprompt("Was soll auf die Liste?")
      .getResponse();
  },
};

exports.handler = Alexa.SkillBuilders.custom()
  .addRequestHandlers(
    LaunchRequestHandler,
    AddItemsIntentHandler,
    HelpIntentHandler,
    CancelAndStopIntentHandler,
    FallbackIntentHandler,
    SessionEndedRequestHandler
  )
  .addErrorHandlers(ErrorHandler)
  .lambda();
