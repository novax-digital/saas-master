# SaaS Master

Alle Stripe-Konten deiner SaaS-Projekte in einem Dashboard: Kennzahlen (MRR, Umsatz,
Kunden, Guthaben), Live-Ereignis-Feed und Push-Benachrichtigungen über
[Pushover](https://pushover.net) — z. B. bei jeder neuen Zahlung.

Stack: Next.js 15 · Supabase-Postgres · Vercel (Pro, Minuten-Cron) · Pushover.
Details zur Architektur: [CONCEPT.md](CONCEPT.md).

## 1. Supabase einrichten (einmalig, ~2 Min.)

1. Auf [supabase.com](https://supabase.com) ein Projekt anlegen (Region z. B. `eu-central-1`).
2. **Project Settings → Database → Connection string** → Reiter **Transaction pooler**
   (Port **6543**) kopieren und das Datenbank-Passwort einsetzen.
3. Diesen Wert als `DATABASE_URL` verwenden (lokal in `.env.local`, auf Vercel als Env-Variable).

Das Tabellen-Schema legt die App beim ersten Zugriff automatisch an — keine Migrationen nötig.
Es wird nur die Postgres-Datenbank von Supabase genutzt (kein Supabase-Auth/SDK).

## 2. Lokal starten

```bash
npm install
# .env.local anlegen (siehe .env.example): DATABASE_URL, APP_SECRET, CRON_SECRET
npm run dev
```

→ <http://localhost:3000> öffnen. Beim ersten Start legst du unter `/setup` deinen
Admin-Account an. Lokal läuft der Hintergrund-Sync automatisch im Dev-Server
(Tick alle 30 s), ein Cron ist nicht nötig.

## 3. Auf Vercel deployen

1. Repo zu GitHub pushen und in Vercel importieren (oder `npx vercel` im Projektordner).
2. In Vercel unter **Settings → Environment Variables** setzen (Production + Preview):
   - `DATABASE_URL` — Supabase Transaction-Pooler-URL (siehe oben)
   - `APP_SECRET` — langer Zufallswert, z. B. `openssl rand -hex 32`
   - `CRON_SECRET` — Zufallswert, z. B. `openssl rand -hex 24`
3. Deployen. Die [vercel.json](vercel.json) registriert den Cron `/api/cron/sync`
   **jede Minute** (Vercel Pro). Vercel authentifiziert sich dabei automatisch mit
   dem `CRON_SECRET`.
4. App öffnen → `/setup` → Admin-Account anlegen → Projekte + Pushover einrichten. Fertig.

**Wichtig:** `APP_SECRET` nach dem ersten Projekt nicht mehr ändern — damit sind die
gespeicherten Stripe-Keys verschlüsselt. Lokal und auf Vercel dasselbe `APP_SECRET`
verwenden, wenn beide dieselbe Datenbank nutzen (sonst kann eine Seite die Keys der
anderen nicht entschlüsseln).

## 4. Stripe-Konten verbinden

Pro SaaS-Projekt im Stripe-Dashboard unter
[API-Keys](https://dashboard.stripe.com/apikeys) am besten einen **Restricted Key**
anlegen (empfohlen, Nur-Lese-Rechte genügen):

| Ressource | Berechtigung |
|---|---|
| Charges, Customers, Subscriptions, Events, Balance | **Read** |

Den Key (`rk_live_…`) in der App unter **+ Projekt** eintragen. Er wird mit
AES-256-GCM verschlüsselt gespeichert und nie an den Browser ausgeliefert.

## 5. Pushover verbinden

In der App unter **Einstellungen**: API-Token einer registrierten
[Pushover-Application](https://pushover.net/apps) + deinen User Key eintragen,
„Test-Push senden“ klicken. Pro Ereignistyp (Zahlung, neuer Kunde, Kündigung,
fehlgeschlagene Zahlung, …) einzeln abschaltbar.

## Betrieb & Grenzen

- **Latenz:** Ereignisse werden per Polling erkannt — Cron jede Minute, Abgleich
  laut Einstellung (Standard: alle 2 Min.) → Push typischerweise 1–3 Min. nach der Zahlung.
- **Erstimport:** Beim Anlegen eines Projekts wird der Feed der letzten 7 Tage
  importiert, ohne Push-Flut.
- **Kennzahlen:** MRR = aktive Abo-Positionen, auf Monat normalisiert (Rabatte/Steuern
  unberücksichtigt); Berechnungen mit Seitenlimits (sehr große Konten → Werte als „≥“ markiert).
- **Sicherheit:** Session als signiertes httpOnly-Cookie; alle Seiten/APIs prüfen
  serverseitig; Stripe-Keys nur verschlüsselt in der DB; Fehlermeldungen werden von
  Key-Fragmenten bereinigt.
