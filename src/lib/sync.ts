import {
  db,
  now,
  listProjectsWithKeys,
  getProjectWithKey,
  type ProjectSecretRow,
} from "./db";
import { getSettings } from "./settings";
import { sendPush } from "./pushover";
import {
  stripeClientForProject,
  NOTABLE_EVENT_TYPES,
  describeEvent,
  computeMetrics,
  type DescribedEvent,
} from "./stripe";
import type Stripe from "stripe";

/** Überlappung beim Event-Polling — Dedupe läuft über die Event-ID (PK). */
const EVENT_OVERLAP_SEC = 60;
const MAX_EVENTS_PER_SYNC = 1000;
/** Ab so vielen Ereignissen auf einmal gibt es eine Sammel-Push statt Einzel-Pushes. */
const PUSH_BATCH_THRESHOLD = 8;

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

/** Pollt neue Stripe-Events, speichert sie und verschickt Pushover-Nachrichten. */
export async function syncProjectEvents(project: ProjectSecretRow): Promise<number> {
  const sql = await db();
  const settings = await getSettings();
  const stripe = stripeClientForProject(project);
  const isFirstSync = project.last_event_created == null;

  const createdFilter = isFirstSync
    ? { gte: now() - 7 * 86400 } // Erstimport: Feed der letzten 7 Tage, ohne Pushes
    : { gte: Math.max(0, (project.last_event_created as number) - EVENT_OVERLAP_SEC) };

  const fresh: { ev: Stripe.Event; desc: DescribedEvent }[] = [];
  let maxCreated = project.last_event_created ?? 0;
  let count = 0;
  for await (const ev of stripe.events.list({
    limit: 100,
    types: [...NOTABLE_EVENT_TYPES],
    created: createdFilter,
  })) {
    if (++count > MAX_EVENTS_PER_SYNC) break;
    if (ev.created > maxCreated) maxCreated = ev.created;
    const desc = describeEvent(ev);
    if (!desc) continue;
    const res = await sql`
      INSERT INTO events (id, project_id, type, created, title, detail, amount, currency)
      VALUES (${ev.id}, ${project.id}, ${ev.type}, ${ev.created},
              ${`${desc.emoji} ${desc.title}`}, ${desc.detail || null},
              ${desc.amount}, ${desc.currency})
      ON CONFLICT (id) DO NOTHING`;
    if (res.count === 1) fresh.push({ ev, desc });
  }

  if (!isFirstSync && fresh.length > 0) {
    const toNotify = fresh.filter((f) => settings.notify[f.desc.notifyKey]);
    if (toNotify.length > PUSH_BATCH_THRESHOLD) {
      await sendPush({
        title: `📊 ${project.name}`,
        message: `${toNotify.length} neue Stripe-Ereignisse seit dem letzten Abgleich.`,
      });
    } else {
      toNotify.sort((a, b) => a.ev.created - b.ev.created);
      for (const f of toNotify) {
        await sendPush({
          title: `${f.desc.emoji} ${f.desc.title} – ${project.name}`,
          message: f.desc.detail || f.desc.title,
          priority: f.desc.notifyKey === "failed_payment" ? 1 : 0,
        });
      }
    }
  }

  await sql`
    UPDATE projects
    SET last_event_created = ${maxCreated > 0 ? maxCreated : now()},
        last_event_sync_at = ${now()},
        last_error = NULL
    WHERE id = ${project.id}`;

  return fresh.length;
}

/** Berechnet Kennzahlen neu und persistiert sie (inkl. Tagesumsätzen für Charts). */
export async function syncProjectMetrics(project: ProjectSecretRow): Promise<void> {
  const stripe = stripeClientForProject(project);
  const metrics = await computeMetrics(stripe);
  const sql = await db();
  await sql.begin(async (tx) => {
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
  // last_event_sync_at mitschreiben, damit ein kaputtes Projekt nicht bei jedem Tick hämmert
  const sql = await db();
  await sql`
    UPDATE projects SET last_error = ${msg}, last_event_sync_at = ${now()}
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
