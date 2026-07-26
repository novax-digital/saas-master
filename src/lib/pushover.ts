import { db, now } from "./db";
import { getSettings } from "./settings";

const PUSHOVER_URL = "https://api.pushover.net/1/messages.json";

export interface PushOptions {
  title: string;
  message: string;
  /** -2 … 2, Pushover-Prioritäten. Default 0. */
  priority?: number;
  url?: string;
  urlTitle?: string;
  /** Bild-Anhang (z. B. Projekt-Icon) als Base64 ohne data:-Präfix. */
  attachmentB64?: string;
  /** MIME-Typ des Anhangs, z. B. "image/png". */
  attachmentType?: string;
}

export interface PushResult {
  ok: boolean;
  error?: string;
  skipped?: boolean;
}

async function logPush(title: string, message: string, ok: boolean, error?: string) {
  try {
    const sql = await db();
    await sql`
      INSERT INTO push_log (created_at, title, message, ok, error)
      VALUES (${now()}, ${title}, ${message}, ${ok ? 1 : 0}, ${error ?? null})`;
    // Log klein halten
    await sql`
      DELETE FROM push_log
      WHERE id NOT IN (SELECT id FROM push_log ORDER BY id DESC LIMIT 200)`;
  } catch (e) {
    console.error("[pushover] Log-Fehler:", e);
  }
}

/**
 * Sendet eine Pushover-Nachricht mit den gespeicherten Zugangsdaten
 * (oder `creds`-Override, z. B. für den Test-Button vor dem Speichern).
 */
export async function sendPush(
  opts: PushOptions,
  creds?: { token: string; user: string }
): Promise<PushResult> {
  const settings = await getSettings();
  const token = creds?.token ?? settings.pushoverToken;
  const user = creds?.user ?? settings.pushoverUser;
  if (!token || !user) {
    return { ok: false, skipped: true, error: "Pushover ist nicht konfiguriert" };
  }

  const body = new URLSearchParams({
    token,
    user,
    title: opts.title,
    message: opts.message,
    priority: String(opts.priority ?? 0),
  });
  if (opts.priority === 2) {
    // Emergency-Priorität verlangt retry/expire
    body.set("retry", "60");
    body.set("expire", "600");
  }
  if (opts.url) body.set("url", opts.url);
  if (opts.urlTitle) body.set("url_title", opts.urlTitle);
  if (opts.attachmentB64 && opts.attachmentType) {
    body.set("attachment_base64", opts.attachmentB64);
    body.set("attachment_type", opts.attachmentType);
  }

  try {
    const res = await fetch(PUSHOVER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => null)) as
      | { status?: number; errors?: string[] }
      | null;
    if (res.ok && data?.status === 1) {
      await logPush(opts.title, opts.message, true);
      return { ok: true };
    }
    const error = data?.errors?.join(", ") || `HTTP ${res.status}`;
    await logPush(opts.title, opts.message, false, error);
    return { ok: false, error };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await logPush(opts.title, opts.message, false, error);
    return { ok: false, error };
  }
}
