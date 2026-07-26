import {
  db,
  now,
  listProjectsWithKeys,
  getProjectWithKey,
  type ProjectSecretRow,
} from "./db";
import { getSettings } from "./settings";
import { sendPush } from "./pushover";
import { berlinDayString } from "./format";
import {
  stripeClientForProject,
  NOTABLE_EVENT_TYPES,
  TYPE_TO_NOTIFY,
  describeEvent,
  computeMetrics,
} from "./stripe";

/** Überlappung beim Event-Polling — Dedupe läuft über die Event-ID (PK). */
const EVENT_OVERLAP_SEC = 60;
/**
 * Reines Sicherheitsnetz gegen pathologische Konten. Das Fenster wird komplett
 * ausgelesen (Auto-Pagination); nur bei Erreichen dieses Limits wird gekappt —
 * dann mit explizitem Hinweis in last_error statt stillem Datenverlust.
 */
const MAX_EVENTS_PER_SYNC = 10_000;
/** Ab so vielen Ereignissen auf einmal gibt es eine Sammel-Push statt Einzel-Pushes. */
const PUSH_BATCH_THRESHOLD = 8;
/** Unbenachrichtigte Events älter als das gelten als verjährt (kein Push-Nachschlag). */
const NOTIFY_MAX_AGE_SEC = 24 * 3600;

export interface SyncOutcome {
  projectId: number;
  name: string;
  ok: boolean;
  newEvents: number;
  error?: string;
}

/** Entfernt Stripe-Key-Fragmente (auch maskierte) aus Fehlermeldungen. */
export function sanitizeStripeError(msg: string): string {
  return msg.replace(/\b[sprk]k?_(?:live|test)_[A-Za-z0-9*_]+/g, "•••");
}

/**
 * Lease gegen überlappende Sync-Läufe (Cron-Lambda + „Jetzt syncen“-Button).
 * Atomarer UPDATE-Claim statt Advisory-Lock — Session-Locks sind auf dem
 * Supabase-Transaction-Pooler nicht zuverlässig. Ablauf deckt abgestürzte Läufe ab.
 */
const SYNC_LEASE_SEC = 300;

async function acquireSyncLease(projectId: number): Promise<boolean> {
  const sql = await db();
  const nowSec = now();
  const rows = await sql`
    UPDATE projects SET sync_lock_until = ${nowSec + SYNC_LEASE_SEC}
    WHERE id = ${projectId}
      AND (sync_lock_until IS NULL OR sync_lock_until < ${nowSec})
    RETURNING id`;
  return rows.length === 1;
}

async function releaseSyncLease(projectId: number): Promise<void> {
  const sql = await db();
  await sql`UPDATE projects SET sync_lock_until = NULL WHERE id = ${projectId}`;
}

/**
 * Pollt neue Stripe-Events und speichert sie. Benachrichtigungen laufen als
 * Outbox: Events werden mit notified=0 gespeichert und erst nach erfolgreichem
 * Push auf 1 gesetzt — stirbt der Prozess dazwischen, holt der nächste Lauf
 * den Push nach (at-least-once statt still verloren).
 */
export async function syncProjectEvents(project: ProjectSecretRow): Promise<number> {
  const sql = await db();
  const settings = await getSettings();
  const stripe = stripeClientForProject(project);
  const isFirstSync = project.last_event_created == null;

  const createdFilter = isFirstSync
    ? { gte: now() - 7 * 86400 } // Erstimport: Feed der letzten 7 Tage, ohne Pushes
    : { gte: Math.max(0, (project.last_event_created as number) - EVENT_OVERLAP_SEC) };

  let inserted = 0;
  let maxCreated = project.last_event_created ?? 0;
  let count = 0;
  let capped = false;
  for await (const ev of stripe.events.list({
    limit: 100,
    types: [...NOTABLE_EVENT_TYPES],
    created: createdFilter,
  })) {
    if (++count > MAX_EVENTS_PER_SYNC) {
      capped = true;
      break;
    }
    if (ev.created > maxCreated) maxCreated = ev.created;
    const desc = describeEvent(ev);
    if (!desc) continue;
    const res = await sql`
      INSERT INTO events (id, project_id, type, created, title, detail, amount, currency, notified)
      VALUES (${ev.id}, ${project.id}, ${ev.type}, ${ev.created},
              ${`${desc.emoji} ${desc.title}`}, ${desc.detail || null},
              ${desc.amount}, ${desc.currency}, ${isFirstSync ? 1 : 0})
      ON CONFLICT (id) DO NOTHING`;
    inserted += res.count;
  }

  // Cursor fortschreiben. Bei Kappung explizit warnen — Events sind dann
  // nachweislich übersprungen worden (nur bei >10k Events pro Fenster möglich).
  await sql`
    UPDATE projects
    SET last_event_created = ${maxCreated > 0 ? maxCreated : now()},
        last_event_sync_at = ${now()},
        last_error = ${
          capped
            ? `Event-Import gekappt (> ${MAX_EVENTS_PER_SYNC} Ereignisse) — ältere Ereignisse dieses Zeitraums fehlen im Feed`
            : null
        }
    WHERE id = ${project.id}`;
  if (capped) {
    console.error(`[sync] ${project.name}: Event-Fenster gekappt (> ${MAX_EVENTS_PER_SYNC})`);
  }

  // ---- Push-Outbox abarbeiten (neue + liegengebliebene Events) ----
  await sql`
    UPDATE events SET notified = 1
    WHERE project_id = ${project.id} AND notified = 0
      AND created <= ${now() - NOTIFY_MAX_AGE_SEC}`;
  const pending = await sql<
    { id: string; type: string; created: number; title: string; detail: string | null }[]
  >`
    SELECT id, type, created, title, detail FROM events
    WHERE project_id = ${project.id} AND notified = 0
    ORDER BY created ASC LIMIT 100`;

  const markDone = (ids: string[]) =>
    ids.length === 0
      ? Promise.resolve()
      : sql`UPDATE events SET notified = 1 WHERE id IN ${sql(ids)}`.then(() => undefined);

  const muted = pending.filter((p) => !settings.notify[TYPE_TO_NOTIFY[p.type] ?? "payment"]);
  await markDone(muted.map((m) => m.id));
  const toNotify = pending.filter((p) => settings.notify[TYPE_TO_NOTIFY[p.type] ?? "payment"]);

  // Projekt-Icon als Bild-Anhang der Push-Nachricht (falls hochgeladen)
  const iconPrefix = "data:image/png;base64,";
  const attachment = project.icon?.startsWith(iconPrefix)
    ? { attachmentB64: project.icon.slice(iconPrefix.length), attachmentType: "image/png" }
    : {};

  if (toNotify.length > PUSH_BATCH_THRESHOLD) {
    const res = await sendPush({
      title: `📊 ${project.name}`,
      message: `${toNotify.length} neue Stripe-Ereignisse seit dem letzten Abgleich.`,
      ...attachment,
    });
    if (res.ok || res.skipped) await markDone(toNotify.map((t) => t.id));
  } else {
    for (const p of toNotify) {
      const res = await sendPush({
        title: `${p.title} – ${project.name}`,
        message: p.detail || p.title,
        priority: TYPE_TO_NOTIFY[p.type] === "failed_payment" ? 1 : 0,
        ...attachment,
      });
      // skipped = Pushover nicht konfiguriert -> nicht endlos wiederholen
      if (res.ok || res.skipped) await markDone([p.id]);
    }
  }

  return inserted;
}

/** Berechnet Kennzahlen neu und persistiert sie (inkl. Tagesumsätzen für Charts). */
export async function syncProjectMetrics(project: ProjectSecretRow): Promise<void> {
  const stripe = stripeClientForProject(project);
  const metrics = await computeMetrics(stripe);
  const sql = await db();
  const windowStartDay = berlinDayString(now() - 31 * 86400);
  await sql.begin(async (tx) => {
    // Fenster ersetzen statt nur upserten — sonst bleibt nach einem Voll-Refund
    // der alte Tageswert als Phantom-Umsatz stehen.
    await tx`
      DELETE FROM daily_revenue
      WHERE project_id = ${project.id} AND day >= ${windowStartDay}`;
    for (const [day, byCur] of Object.entries(metrics.dailyRevenue)) {
      for (const [cur, amount] of Object.entries(byCur)) {
        await tx`
          INSERT INTO daily_revenue (project_id, day, currency, amount)
          VALUES (${project.id}, ${day}, ${cur}, ${amount})
          ON CONFLICT (project_id, day, currency) DO UPDATE SET amount = EXCLUDED.amount`;
      }
    }
    await tx`
      UPDATE projects
      SET metrics_json = ${JSON.stringify(metrics)},
          metrics_synced_at = ${now()},
          last_error = NULL
      WHERE id = ${project.id}`;
  });
}

async function recordError(projectId: number, e: unknown): Promise<string> {
  const msg = sanitizeStripeError(e instanceof Error ? e.message : String(e));
  // Beide Sync-Zeitstempel mitschreiben, damit ein kaputtes Projekt weder den
  // Event- noch den Kennzahlen-Sync bei jedem Tick erneut hämmert.
  const sql = await db();
  await sql`
    UPDATE projects
    SET last_error = ${msg}, last_event_sync_at = ${now()}, metrics_synced_at = ${now()}
    WHERE id = ${projectId}`;
  return msg;
}

/** Kompletter Sync eines Projekts (Events + Kennzahlen), z. B. für den „Jetzt syncen“-Button. */
export async function syncProject(projectId: number): Promise<SyncOutcome> {
  const project = await getProjectWithKey(projectId);
  if (!project) {
    return { projectId, name: "?", ok: false, newEvents: 0, error: "Projekt nicht gefunden" };
  }
  if (!(await acquireSyncLease(projectId))) {
    return {
      projectId,
      name: project.name,
      ok: false,
      newEvents: 0,
      error: "Sync läuft bereits — bitte kurz warten",
    };
  }
  try {
    const newEvents = await syncProjectEvents(project);
    await syncProjectMetrics(project);
    return { projectId, name: project.name, ok: true, newEvents };
  } catch (e) {
    return {
      projectId,
      name: project.name,
      ok: false,
      newEvents: 0,
      error: await recordError(projectId, e),
    };
  } finally {
    await releaseSyncLease(projectId);
  }
}

/** Vom Poller/Cron aufgerufen: synct alle Projekte, deren Intervalle abgelaufen sind. */
export async function syncAllDue(opts: { force?: boolean } = {}): Promise<SyncOutcome[]> {
  const settings = await getSettings();
  const results: SyncOutcome[] = [];
  const nowSec = now();
  for (const project of await listProjectsWithKeys()) {
    const eventsDue =
      opts.force ||
      project.last_event_sync_at == null ||
      nowSec - project.last_event_sync_at >= settings.eventPollSeconds;
    const metricsDue =
      opts.force ||
      project.metrics_synced_at == null ||
      nowSec - project.metrics_synced_at >= settings.metricsPollSeconds;
    if (!eventsDue && !metricsDue) continue;
    if (!(await acquireSyncLease(project.id))) continue; // ein anderer Lauf ist dran
    try {
      let newEvents = 0;
      if (eventsDue) newEvents = await syncProjectEvents(project);
      if (metricsDue) await syncProjectMetrics(project);
      results.push({ projectId: project.id, name: project.name, ok: true, newEvents });
    } catch (e) {
      results.push({
        projectId: project.id,
        name: project.name,
        ok: false,
        newEvents: 0,
        error: await recordError(project.id, e),
      });
    } finally {
      await releaseSyncLease(project.id);
    }
  }
  return results;
}
