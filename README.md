# 🛒 Einkaufsliste – Alexa + Laufweg-Sortierung

Mobile-first PWA (Next.js + Tailwind + Supabase), die Einkäufe von Alexa empfängt,
nach Läden (Lidl, E-Center, dm …) trennt und innerhalb jedes Ladens nach eurem
persönlichen Laufweg sortiert. Echtzeit-Sync zwischen Alexa, deinem Handy und dem
Handy deines Partners / deiner Partnerin.

**Komplett kostenlos:** App auf **GitHub Pages**, Daten + Alexa-Webhook bei **Supabase** (Free-Tarif).

```
Alexa ──"Milch, Klopapier und Bananen"──▶ Alexa-Skill (Alexa-Hosted, gratis)
                                             │ POST + Bearer-Token
                                             ▼
                              Supabase Edge Function  alexa-webhook
                                             │ Parser + Wörterbuch
                                             ▼
                                    Supabase Postgres ──Realtime──▶ PWA (GitHub Pages) auf beiden Handys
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
supabase/schema.sql                     Tabellen, Trigger, RLS, Realtime
supabase/seed.sql                       Lidl, E-Center, dm + Laufwege + Start-Wörterbuch
supabase/functions/_shared/             Parser, Wörterbuch-Zuordnung, Webhook-Logik (von App UND Function genutzt)
supabase/functions/alexa-webhook/       Edge Function (Deno) für den Alexa-Skill
src/components/ShoppingApp.tsx          Hauptansicht (Tabs, Unsortiert, Laden, Alle, Im Wagen)
src/components/Settings.tsx             Läden, Laufweg-Editor, Wörterbuch
.github/workflows/deploy.yml            Build + GitHub Pages (+ optional Function-Deploy)
alexa-skill/                            Alexa-Hosted Skill (Node.js) + Interaktionsmodell de-DE
tests/                                  Vitest (Parser + Webhook)
```

## Einrichtung

### 1. Supabase (Datenbank + Login)

1. Projekt auf <https://supabase.com> anlegen (Region z. B. Frankfurt).
2. **SQL Editor** → Inhalt von `supabase/schema.sql` ausführen, danach `supabase/seed.sql`.
3. **Authentication → Users → Add user**: Accounts für dich und deinen Partner anlegen
   (E-Mail + Passwort, „Auto Confirm User“). Oder ein gemeinsamer Account.
4. **Authentication → Sign In / Providers → Email**: „Allow new users to sign up“ **ausschalten**.
   Sonst könnte sich jede:r mit dem öffentlichen Schlüssel registrieren und eure Liste lesen.
5. **Project Settings → API**: *Project URL*, *anon/publishable key* und die *Project-Ref*
   (der Teil vor `.supabase.co`) notieren.

### 2. GitHub Pages (die App)

1. Neues Repository auf GitHub anlegen, z. B. `einkaufsliste`, **öffentlich**
   (Pages ist im Gratis-Konto nur für öffentliche Repos verfügbar – unkritisch, im Code steckt
   nichts Geheimes; eure Daten schützt der Login).
2. Hochladen:
   ```bash
   git remote add origin https://github.com/DEIN-NAME/einkaufsliste.git
   git push -u origin main
   ```
3. Im Repo **Settings → Pages → Build and deployment → Source: „GitHub Actions“**.
4. **Settings → Secrets and variables → Actions → Tab „Variables“ → New repository variable**:
   - `SUPABASE_URL` = Project URL
   - `SUPABASE_ANON_KEY` = anon/publishable key
5. **Actions**-Tab → Workflow „Deploy“ → *Run workflow* (oder einfach erneut pushen).
   Nach ~2 Minuten läuft die App unter `https://DEIN-NAME.github.io/einkaufsliste/`.

**Aufs Handy:** Adresse öffnen → einloggen →
iPhone: Safari → Teilen → *Zum Home-Bildschirm* · Android: Chrome → ⋮ → *App installieren*.

### 3. Alexa-Webhook (Supabase Edge Function)

Zuerst ein langes Zufalls-Token erzeugen, z. B. `openssl rand -hex 32`.

**Variante A – automatisch über GitHub (nichts installieren):**

1. Access Token erstellen: <https://supabase.com/dashboard/account/tokens>
2. Im GitHub-Repo unter *Secrets and variables → Actions*:
   - Variable `SUPABASE_PROJECT_REF` = Project-Ref
   - Secret `SUPABASE_ACCESS_TOKEN` = Access Token
   - Secret `ALEXA_WEBHOOK_SECRET` = dein Zufalls-Token
3. Workflow erneut laufen lassen → Job *deploy-function* deployt die Function und setzt das Token.

**Variante B – lokal mit der Supabase CLI:**

```bash
npx supabase login
npx supabase functions deploy alexa-webhook --project-ref DEIN-REF --no-verify-jwt
npx supabase secrets set --project-ref DEIN-REF ALEXA_WEBHOOK_SECRET=DEIN-TOKEN
```

URL der Function: `https://DEIN-REF.supabase.co/functions/v1/alexa-webhook`

Testen:

```bash
curl -X POST https://DEIN-REF.supabase.co/functions/v1/alexa-webhook \
  -H "Authorization: Bearer DEIN-TOKEN" \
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

### 4. Alexa-Skill

> Hinweis: Amazon hat die Listen-API für Drittanbieter abgeschaltet – die eingebaute
> Alexa-Einkaufsliste lässt sich nicht automatisch auslesen. Deshalb der eigene Skill.

1. <https://developer.amazon.com/alexa/console/ask> → **Create Skill**
   - Name: *Meine Einkaufsliste*, Sprache **Deutsch (DE)**
   - Modell: **Custom**, Hosting: **Alexa-hosted (Node.js)**, Template: *Start from Scratch*.
2. **Build → Interaction Model → JSON Editor**: Inhalt von
   `alexa-skill/interactionModels/custom/de-DE.json` einfügen → *Save* → *Build Skill*.
3. **Code**-Tab: `index.js` und `package.json` durch die Dateien aus `alexa-skill/lambda/` ersetzen.
   Oben in `index.js` `WEBHOOK_URL` (Function-URL) und `WEBHOOK_SECRET` (dein Token) eintragen → *Deploy*.
   Der Code liegt in deinem privaten Alexa-Hosted-Repo – das Token **nicht** ins öffentliche GitHub-Repo committen.
4. **Test**-Tab → *Development* aktivieren. Der Skill ist danach auf allen Echo-Geräten deines
   Amazon-Kontos verfügbar (ohne Veröffentlichung).

Sprechen:

- „Alexa, sag meine Einkaufsliste, setze Milch, Klopapier und Bananen auf die Liste.“
- „Alexa, sag meine Einkaufsliste, füge dm Zahnpasta hinzu.“
- „Alexa, öffne meine Einkaufsliste.“ → „Was soll auf die Liste?“ → „Käse bei Lidl.“

Tipp: In der Alexa-App eine **Routine** anlegen (Auslöser „Alexa, Einkauf“ → Aktion *Benutzerdefiniert*:
„sag meine Einkaufsliste …“), wenn dir der Aufruf zu lang ist.

## Lokal entwickeln

```bash
npm install
cp .env.example .env.local   # Supabase-URL + anon key eintragen
npm run dev                  # http://localhost:3000
npm test                     # Parser- und Webhook-Tests
```

## Sicherheit

- Die App nutzt nur den öffentlichen `anon`-Key; alle Tabellen sind per RLS auf eingeloggte Nutzer beschränkt.
- Der `service_role`-Key existiert nur in der Edge Function (stellt Supabase automatisch bereit).
- Die Function prüft das Token zeitkonstant, lehnt Tokens < 16 Zeichen ab und begrenzt Text auf 2000 Zeichen.

## Gratis-Grenzen

- Supabase pausiert Free-Projekte nach ca. einer Woche ohne Aktivität – im Dashboard mit einem Klick wieder an.
- Offline öffnet die App sich (Service Worker), Abhaken wird aber erst mit Netz gespeichert.
