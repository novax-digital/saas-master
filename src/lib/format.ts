const ZERO_DECIMAL = new Set([
  "bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga",
  "pyg", "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf",
]);

/** Teiler von Stripe-Minor-Units zur Hauptwährung (100, bei JPY & Co. 1). */
export function currencyMinorFactor(currency: string | null | undefined): number {
  return ZERO_DECIMAL.has((currency ?? "eur").toLowerCase()) ? 1 : 100;
}

export const TZ = "Europe/Berlin";

/** Stripe-Minor-Units (Cent) → "29,00 €". Kennt Null-Dezimal-Währungen (JPY …). */
export function formatMoney(amountMinor: number, currency: string | null | undefined): string {
  const cur = (currency ?? "eur").toLowerCase();
  const value = ZERO_DECIMAL.has(cur) ? amountMinor : amountMinor / 100;
  try {
    return new Intl.NumberFormat("de-DE", {
      style: "currency",
      currency: cur.toUpperCase(),
      maximumFractionDigits: ZERO_DECIMAL.has(cur) ? 0 : 2,
    }).format(value);
  } catch {
    return `${value.toFixed(2)} ${cur.toUpperCase()}`;
  }
}

export function formatDateTime(unixSec: number): string {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(unixSec * 1000));
}

export function formatRelative(unixSec: number): string {
  const diff = Math.floor(Date.now() / 1000) - unixSec;
  if (diff < 60) return "gerade eben";
  if (diff < 3600) return `vor ${Math.floor(diff / 60)} Min.`;
  if (diff < 86400) return `vor ${Math.floor(diff / 3600)} Std.`;
  if (diff < 7 * 86400) return `vor ${Math.floor(diff / 86400)} Tg.`;
  return formatDateTime(unixSec).split(",")[0];
}

/** "2026-07-26" für einen Unix-Zeitpunkt, Kalendertag in Europe/Berlin. */
export function berlinDayString(unixSec: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(unixSec * 1000));
  return parts; // en-CA liefert bereits YYYY-MM-DD
}

/** "26.07." aus "2026-07-26" */
export function formatDayShort(dayIso: string): string {
  const [, m, d] = dayIso.split("-");
  return `${d}.${m}.`;
}

function berlinOffsetMs(atMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    timeZoneName: "longOffset",
  }).formatToParts(new Date(atMs));
  const tzName = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT+00:00";
  const m = tzName.match(/GMT([+-])(\d{2}):(\d{2})/);
  if (!m) return 0;
  const sign = m[1] === "-" ? -1 : 1;
  return sign * (parseInt(m[2], 10) * 60 + parseInt(m[3], 10)) * 60_000;
}

function berlinMidnightUnix(year: number, month: number, day: number): number {
  // Erst mit UTC-Mitternacht schätzen, dann mit dem tatsächlichen Offset korrigieren.
  let guess = Date.UTC(year, month - 1, day);
  guess -= berlinOffsetMs(guess);
  // Zweiter Durchlauf fängt DST-Kanten ab.
  guess = Date.UTC(year, month - 1, day) - berlinOffsetMs(guess);
  return Math.floor(guess / 1000);
}

/** Unix-Zeitpunkt von 00:00 (Europe/Berlin) des Tages, in den `unixSec` fällt. */
export function berlinStartOfDay(unixSec: number): number {
  const [y, m, d] = berlinDayString(unixSec).split("-").map(Number);
  return berlinMidnightUnix(y, m, d);
}

/** Unix-Zeitpunkt von 00:00 (Europe/Berlin) am 1. des Monats, in den `unixSec` fällt. */
export function berlinStartOfMonth(unixSec: number): number {
  const [y, m] = berlinDayString(unixSec).split("-").map(Number);
  return berlinMidnightUnix(y, m, 1);
}

/**
 * Die letzten n Kalendertage (Europe/Berlin) als YYYY-MM-DD, aufsteigend, heute
 * inklusive. Reine Kalender-Arithmetik — 86400-Sekunden-Schritte würden an
 * DST-Umstellungstagen Tage doppeln/überspringen.
 */
export function lastNDays(n: number): string[] {
  const [y, m, d] = berlinDayString(Math.floor(Date.now() / 1000))
    .split("-")
    .map(Number);
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    days.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  }
  return days;
}
