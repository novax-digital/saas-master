import postgres from "postgres";
import { berlinDayString } from "./format";

declare global {
  // eslint-disable-next-line no-var
  var __sql: postgres.Sql | undefined;
  // eslint-disable-next-line no-var
  var __schemaReady: Promise<void> | undefined;
}

function createSql(): postgres.Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL fehlt (.env.local bzw. Vercel-Env)");
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  return postgres(url, {
    // Supabase Transaction-Pooler (Port 6543) unterstützt keine Prepared Statements
    prepare: false,
    // "require" = TLS ohne Zertifikatsprüfung. Supabase signiert mit eigener CA,
    // strikte Verifikation schlägt daher ohne CA-Bundle fehl (geprüft).
    max: 5,
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: isLocal ? false : "require",
  });
}

function getSql(): postgres.Sql {
  if (!globalThis.__sql) globalThis.__sql = createSql();
  return globalThis.__sql;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  name TEXT NOT NULL,
  stripe_key_enc TEXT NOT NULL,
  stripe_account_label TEXT,
  livemode INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  last_event_created INTEGER,
  last_event_sync_at INTEGER,
  metrics_json TEXT,
  metrics_synced_at INTEGER,
  last_error TEXT
);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  created INTEGER NOT NULL,
  title TEXT NOT NULL,
  detail TEXT,
  amount INTEGER,
  currency TEXT,
  notified INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_events_project_created ON events(project_id, created DESC);
CREATE INDEX IF NOT EXISTS idx_events_created ON events(created DESC);
CREATE TABLE IF NOT EXISTS daily_revenue (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  currency TEXT NOT NULL,
  amount INTEGER NOT NULL,
  PRIMARY KEY (project_id, day, currency)
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS push_log (
  id INTEGER PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  created_at INTEGER NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  ok INTEGER NOT NULL,
  error TEXT
);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS sync_lock_until INTEGER;
ALTER TABLE events ADD COLUMN IF NOT EXISTS notified INTEGER NOT NULL DEFAULT 1;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS icon TEXT;
`;

function ensureSchema(): Promise<void> {
  if (!globalThis.__schemaReady) {
    globalThis.__schemaReady = getSql()
      .unsafe(SCHEMA)
      .then(() => undefined)
      .catch((e) => {
        // Beim nächsten Aufruf erneut versuchen statt dauerhaft kaputt zu bleiben
        globalThis.__schemaReady = undefined;
        throw e;
      });
  }
  return globalThis.__schemaReady;
}

/** Liefert den SQL-Client, Schema garantiert vorhanden. */
export async function db(): Promise<postgres.Sql> {
  await ensureSchema();
  return getSql();
}

export function now(): number {
  return Math.floor(Date.now() / 1000);
}

// ---- Typed row helpers ----------------------------------------------------

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  created_at: number;
}

/** Projektzeile OHNE den verschlüsselten Stripe-Key — sicher für UI/Seiten. */
export interface ProjectRow {
  id: number;
  name: string;
  /** Projekt-Icon als data:image/png-URL (128 px), null = keines. */
  icon: string | null;
  stripe_account_label: string | null;
  livemode: number;
  created_at: number;
  last_event_created: number | null;
  last_event_sync_at: number | null;
  metrics_json: string | null;
  metrics_synced_at: number | null;
  last_error: string | null;
}

/** Nur für die Sync-Engine: inklusive verschlüsseltem Stripe-Key. */
export interface ProjectSecretRow extends ProjectRow {
  stripe_key_enc: string;
}

export interface EventRow {
  id: string;
  project_id: number;
  type: string;
  created: number;
  title: string;
  detail: string | null;
  amount: number | null;
  currency: string | null;
}

export interface DailyRevenueRow {
  project_id: number;
  day: string; // YYYY-MM-DD (Europe/Berlin)
  currency: string;
  amount: number; // Minor Units (Cent)
}

export interface PushLogRow {
  id: number;
  created_at: number;
  title: string;
  message: string;
  ok: number;
  error: string | null;
}

export async function getUserCount(): Promise<number> {
  const sql = await db();
  const [row] = await sql`SELECT COUNT(*)::int AS c FROM users`;
  return (row as { c: number }).c;
}

export async function getUserByEmail(email: string): Promise<UserRow | undefined> {
  const sql = await db();
  const rows = await sql<UserRow[]>`
    SELECT * FROM users WHERE email = ${email.trim().toLowerCase()}`;
  return rows[0];
}

export async function getUserById(id: number): Promise<UserRow | undefined> {
  const sql = await db();
  const rows = await sql<UserRow[]>`SELECT * FROM users WHERE id = ${id}`;
  return rows[0];
}

export async function createUser(email: string, passwordHash: string): Promise<void> {
  const sql = await db();
  await sql`
    INSERT INTO users (email, password_hash, created_at)
    VALUES (${email.trim().toLowerCase()}, ${passwordHash}, ${now()})`;
}

/** Spalten ohne stripe_key_enc — der Key verlässt die Sync-/API-Schicht nie. */
const PROJECT_COLS = [
  "id",
  "name",
  "icon",
  "stripe_account_label",
  "livemode",
  "created_at",
  "last_event_created",
  "last_event_sync_at",
  "metrics_json",
  "metrics_synced_at",
  "last_error",
];

export async function listProjects(): Promise<ProjectRow[]> {
  const sql = await db();
  return await sql<ProjectRow[]>`
    SELECT ${sql(PROJECT_COLS)} FROM projects ORDER BY lower(name)`;
}

export async function getProject(id: number): Promise<ProjectRow | undefined> {
  if (!Number.isFinite(id)) return undefined;
  const sql = await db();
  const rows = await sql<ProjectRow[]>`
    SELECT ${sql(PROJECT_COLS)} FROM projects WHERE id = ${id}`;
  return rows[0];
}

export async function listProjectsWithKeys(): Promise<ProjectSecretRow[]> {
  const sql = await db();
  return await sql<ProjectSecretRow[]>`SELECT * FROM projects ORDER BY lower(name)`;
}

export async function getProjectWithKey(id: number): Promise<ProjectSecretRow | undefined> {
  if (!Number.isFinite(id)) return undefined;
  const sql = await db();
  const rows = await sql<ProjectSecretRow[]>`SELECT * FROM projects WHERE id = ${id}`;
  return rows[0];
}

export async function listEvents(
  opts: { projectId?: number; limit?: number } = {}
): Promise<EventRow[]> {
  const sql = await db();
  const limit = Math.min(opts.limit ?? 50, 500);
  if (opts.projectId != null) {
    return await sql<EventRow[]>`
      SELECT * FROM events WHERE project_id = ${opts.projectId}
      ORDER BY created DESC, id DESC LIMIT ${limit}`;
  }
  return await sql<EventRow[]>`
    SELECT * FROM events ORDER BY created DESC, id DESC LIMIT ${limit}`;
}

export async function listDailyRevenue(
  projectId: number,
  days: number
): Promise<DailyRevenueRow[]> {
  const sql = await db();
  // Cutoff nach Kalendertagen, nicht Zeilen — sonst verdrängen Mehrwährungs-Tage
  // ältere Tage aus dem Chart-Fenster.
  const cutoff = berlinDayString(now() - (days - 1) * 86400);
  return await sql<DailyRevenueRow[]>`
    SELECT * FROM daily_revenue
    WHERE project_id = ${projectId} AND day >= ${cutoff}
    ORDER BY day DESC`;
}

export async function listPushLog(limit: number): Promise<PushLogRow[]> {
  const sql = await db();
  return await sql<PushLogRow[]>`
    SELECT * FROM push_log ORDER BY id DESC LIMIT ${limit}`;
}
