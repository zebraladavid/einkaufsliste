# 🛒 Einkaufsliste – Alexa + Laufweg-Sortierung

Mobile-first PWA (Next.js + Tailwind + Supabase), die Einkäufe von Alexa empfängt,
nach Läden (Lidl, E-Center, dm …) trennt und innerhalb jedes Ladens nach eurem
persönlichen Laufweg sortiert. Echtzeit-Sync zwischen Alexa, deinem Handy und dem
Handy deines Partners / deiner Partnerin.

```
Alexa ──"Milch, Klopapier und Bananen"──▶ Alexa-Skill (Lambda)
                                             │ POST /api/alexa-webhook (Bearer-Secret)
                                             ▼
                                    Next.js API (Vercel) ── Parser + Wörterbuch
                                             │ service_role
                                             ▼
                                    Supabase Postgres ──Realtime──▶ PWA auf beiden Handys
```

## Funktionen

- **Tabs** `Unsortiert (X) | Lidl (X) | E-Center (X) | dm (X) | Alle` – oben fixiert, mit Zählern.
- **Laufweg-Sortierung:** Artikel im Laden-Tab werden streng nach der Reihenfolge der Kategorien gruppiert.
- **Lernendes Wörterbuch** (`item_mappings`): bekannte Artikel landen automatisch im richtigen
  Laden und Gang, unbekannte im Tab *Unsortiert* → 2 Klicks (Laden → Kategorie) → gemerkt.
  Singular/Plural wird toleriert („Banane“ findet „Bananen“).
- **Präfix-Erkennung:** „dm Zahnpasta“, „Lidl Käse“, „Käse bei Lidl“, „E-Center: Aufschnitt“.
  Ein Präfix gilt als Hinweis auch für folgende *unbekannte* Artikel („dm Zahnpasta und Duschgel“).
- **Splitten** an Kommas, Zeilenumbrüchen, „und“, „sowie“; Mengen/Füllwörter („noch 2 Liter Milch bitte“)
  werden für die Zuordnung ignoriert, bleiben aber im Anzeigenamen.
- **Einkaufs-Modus:** großer Tap zum Abhaken, abgehakte Artikel wandern in „Im Wagen“ (einklappbar,
  „Wagen leeren“). Über `⋯` einen Artikel *nur für diesen Einkauf* in einen anderen Laden schieben –
  danach erscheint „Dauerhaft merken“.
- **Eingabeleiste** unten mit Autocomplete aus dem Wörterbuch. Im Laden-Tab landen unbekannte Artikel
  direkt in diesem Laden.
- **Schnell-Import** (📋): geteilte Liste aus der Alexa-App einfügen.
- **Einstellungen:** Läden anlegen/umbenennen/sortieren/löschen, Präfixe & Farbe, Kategorien
  hinzufügen/umbenennen/löschen, Laufweg per Drag & Drop oder ↑/↓, Wörterbuch durchsuchen/bereinigen.
- Dark/Light/System-Mode, installierbar auf dem Homescreen, Doppel-Einträge werden übersprungen.

## Projektstruktur

```
supabase/schema.sql             Tabellen, Trigger, RLS, Realtime
supabase/seed.sql               Lidl, E-Center, dm + Laufwege + Start-Wörterbuch
src/lib/parse.ts                Splitten, Normalisieren, Präfix-Erkennung (rein, getestet)
src/lib/resolve.ts              Zuordnung über Wörterbuch + Alexa-Antwortsatz (rein, getestet)
src/lib/ingest.ts               Text -> Datenbank (Webhook + App nutzen denselben Code)
src/app/api/alexa-webhook/      POST-Endpunkt für den Alexa-Skill
src/components/ShoppingApp.tsx  Hauptansicht (Tabs, Unsortiert, Laden, Alle, Im Wagen)
src/components/Settings.tsx     Läden, Laufweg-Editor, Wörterbuch
alexa-skill/                    Alexa-Hosted Skill (Node.js) + Interaktionsmodell de-DE
tests/parse.test.ts             Vitest
```

## Einrichtung

### 1. Supabase (kostenlos)

1. Projekt auf <https://supabase.com> anlegen.
2. **SQL Editor** → Inhalt von `supabase/schema.sql` ausführen, danach `supabase/seed.sql`.
3. **Authentication → Users → Add user**: Accounts für dich und deinen Partner anlegen
   (E-Mail + Passwort, „Auto Confirm“). Oder ein gemeinsamer Account.
4. **Authentication → Sign In / Providers → Email**: „Allow new users to sign up“ **ausschalten**.
   Sonst könnte sich jede:r mit dem öffentlichen anon-Key registrieren und eure Liste lesen.
5. **Project Settings → API**: URL, `anon`-Key und `service_role`-Key notieren.

### 2. Lokal starten

```bash
npm install
cp .env.example .env.local   # Werte eintragen
npm run dev                  # http://localhost:3000
npm test                     # Parser-Tests
```

### 3. Deploy auf Vercel (aus GitHub)

1. Repo auf GitHub pushen (`git remote add origin … && git push -u origin main`).
2. Auf <https://vercel.com> → *Add New Project* → Repo importieren.
3. Environment Variables setzen:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `ALEXA_WEBHOOK_SECRET` (z. B. `openssl rand -hex 32`).
4. Deploy. Auf dem Handy öffnen → *Zum Home-Bildschirm hinzufügen*.

> Netlify funktioniert genauso (Next.js-Runtime). Reines GitHub Pages geht **nicht**, weil der
> Webhook eine Server-Funktion braucht.

### 4. Webhook testen

```bash
curl -X POST https://DEINE-APP.vercel.app/api/alexa-webhook \
  -H "Authorization: Bearer $ALEXA_WEBHOOK_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"text":"Milch, Klopapier und Bananen und dm Zahnpasta"}'
```

Antwort (Beispiel):

```json
{ "ok": true,
  "speech": "Okay, Milch und Bananen für Lidl, Klopapier und Zahnpasta für dm.",
  "added": [ … ], "duplicates": [], "unsorted": 0 }
```

Alternativ `{ "items": ["Milch", "dm Zahnpasta"] }`. Header `x-webhook-secret` geht auch.

### 5. Alexa-Skill

> Hinweis: Amazon hat die Listen-API für Drittanbieter abgeschaltet – die eingebaute
> Alexa-Einkaufsliste lässt sich nicht automatisch auslesen. Deshalb der eigene Skill.

1. <https://developer.amazon.com/alexa/console/ask> → **Create Skill**
   - Name: *Meine Einkaufsliste*, Sprache **Deutsch (DE)**
   - Modell: **Custom**, Hosting: **Alexa-hosted (Node.js)**, Template: *Start from Scratch*.
2. **Build → Interaction Model → JSON Editor**: Inhalt von
   `alexa-skill/interactionModels/custom/de-DE.json` einfügen → *Save* → *Build Skill*.
3. **Code**-Tab: `index.js` und `package.json` durch die Dateien aus `alexa-skill/lambda/` ersetzen.
   Oben in `index.js` `WEBHOOK_URL` und `WEBHOOK_SECRET` eintragen → *Deploy*.
   (Der Code liegt in deinem privaten Alexa-Hosted-Repo; das Secret nicht öffentlich committen.)
4. **Test**-Tab → *Development* aktivieren. Der Skill ist danach auf allen Echo-Geräten deines
   Amazon-Kontos verfügbar (ohne Veröffentlichung).

Sprechen:

- „Alexa, sag meine Einkaufsliste, setze Milch, Klopapier und Bananen auf die Liste.“
- „Alexa, sag meine Einkaufsliste, füge dm Zahnpasta hinzu.“
- „Alexa, öffne meine Einkaufsliste.“ → „Was soll auf die Liste?“ → „Käse bei Lidl.“

Tipp: In der Alexa-App eine **Routine** anlegen (Auslöser „Alexa, Einkauf“ → Aktion *Benutzerdefiniert*:
„sag meine Einkaufsliste …“), wenn dir der Aufruf zu lang ist.

## Sicherheit

- Browser nutzt nur den `anon`-Key; alle Tabellen sind per RLS auf eingeloggte Nutzer beschränkt.
- Der `service_role`-Key existiert nur serverseitig im Webhook (`server-only`).
- Webhook prüft das Secret zeitkonstant und lehnt Secrets < 16 Zeichen ab; Text ist auf 2000 Zeichen begrenzt.
