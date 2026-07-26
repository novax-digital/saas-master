# SaaS Master — Konzept

Zentrales Dashboard, das beliebig viele Stripe-Konten (je eines pro SaaS-Projekt) vereinheitlicht:
aktuelle Kennzahlen, Live-Ereignisse (neue Zahlungen, neue Kunden, Kündigungen …) und
Push-Benachrichtigungen über Pushover.

## Kernfunktionen

1. **Login** — Einzelbenutzer-Account (E-Mail + Passwort). Beim ersten Start wird über
   `/setup` der Account angelegt, danach ist nur noch Login möglich.
2. **Projekte** — Jedes SaaS-Projekt bekommt Name + Stripe Secret/Restricted Key.
   Der Key wird beim Anlegen live gegen die Stripe-API validiert und **AES-256-GCM-verschlüsselt**
   in der lokalen Datenbank gespeichert.
3. **Sync-Engine** (lokal: Hintergrund-Timer im Dev-Server; auf Vercel: Minuten-Cron
   auf die abgesicherte Route `/api/cron/sync`):
   - **Ereignis-Polling** (Standard: alle 2 Min., 1 API-Request/Projekt): fragt die Stripe
     `/v1/events`-API ab und erkennt neue Zahlungen, Rückerstattungen, neue Kunden,
     neue Abos, Kündigungen und fehlgeschlagene Zahlungen. Deduplizierung über die Stripe-Event-ID.
   - **Kennzahlen-Sync** (Standard: alle 15 Min.): Umsatz heute / laufender Monat,
     Umsatz pro Tag (30 Tage, für Charts), MRR + aktive Abos, neue Kunden im Monat,
     Stripe-Guthaben (verfügbar/ausstehend).
   - Beim **ersten Sync** eines Projekts werden die letzten Ereignisse nur als Feed
     importiert — ohne Push-Flut.
4. **Benachrichtigungen** — via [Pushover](https://pushover.net/api). App-Token + User-Key
   werden in den Einstellungen hinterlegt; pro Ereignistyp einzeln an-/abschaltbar.
   Test-Push-Button inklusive. Fehlgeschlagene Zahlungen gehen mit hoher Priorität raus.
5. **Dashboard** — Übersicht aller Projekte (Kennzahlen-Kacheln, Gesamt-MRR, globaler
   Ereignis-Feed) + Detailseite pro Projekt mit 30-Tage-Umsatzchart und Ereignis-Historie.

## Technik

| Baustein        | Wahl                                                        |
|-----------------|-------------------------------------------------------------|
| Framework       | Next.js 15 (App Router, TypeScript), React 19               |
| Hosting         | Vercel (Pro) — Cron `/api/cron/sync` jede Minute (`vercel.json`), abgesichert per `CRON_SECRET` |
| Datenbank       | Supabase-Postgres via `DATABASE_URL` (Transaction-Pooler, Port 6543); Schema wird automatisch angelegt |
| Auth            | Signierte JWT-Session-Cookies (jose), Passwort-Hash mit bcryptjs |
| Stripe          | Offizielles `stripe`-SDK, ein Client pro Projekt            |
| Verschlüsselung | AES-256-GCM, Schlüssel per scrypt aus `APP_SECRET`          |
| Hintergrund-Jobs| lokal/Self-Host: `instrumentation.ts`-Poller; Vercel: Cron-Route |
| UI              | Tailwind CSS 4, dunkles Dashboard-Design, deutsch           |

## Sicherheit

- Stripe-Keys nie im Klartext auf der Platte, nie im HTML/JSON an den Browser.
- Alle Seiten & API-Routen prüfen die Session serverseitig; httpOnly-Cookie.
- Empfehlung: pro Konto einen **Restricted Key** mit Nur-Lese-Rechten anlegen
  (Charges, Customers, Subscriptions, Events, Balance).

## Grenzen (bewusst)

- Kennzahlen werden mit Seitenlimits berechnet (Schutz vor riesigen Konten):
  Werte werden dann als „≥ …“ markiert.
- MRR = Summe aktiver Abo-Positionen, auf Monat normalisiert; Rabatte/Steuern unberücksichtigt.
- Eine Währung pro Projekt als Primärwährung (die häufigste); Mischwährungen werden getrennt summiert.
