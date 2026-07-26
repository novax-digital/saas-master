import { db } from "./db";

export type NotifyKey =
  | "payment"
  | "refund"
  | "new_customer"
  | "new_subscription"
  | "canceled_subscription"
  | "failed_payment";

export const NOTIFY_LABELS: Record<NotifyKey, string> = {
  payment: "Neue Zahlung",
  refund: "Rückerstattung",
  new_customer: "Neuer Kunde",
  new_subscription: "Neues Abo",
  canceled_subscription: "Abo gekündigt",
  failed_payment: "Zahlung fehlgeschlagen",
};

export interface AppSettings {
  pushoverToken: string;
  pushoverUser: string;
  eventPollSeconds: number;
  metricsPollSeconds: number;
  notify: Record<NotifyKey, boolean>;
}

const DEFAULTS: AppSettings = {
  pushoverToken: "",
  pushoverUser: "",
  eventPollSeconds: 120,
  metricsPollSeconds: 900,
  notify: {
    payment: true,
    refund: true,
    new_customer: true,
    new_subscription: true,
    canceled_subscription: true,
    failed_payment: true,
  },
};

async function readAll(): Promise<Record<string, string>> {
  const sql = await db();
  const rows = await sql<{ key: string; value: string }[]>`SELECT key, value FROM settings`;
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

async function writeKey(key: string, value: string): Promise<void> {
  const sql = await db();
  await sql`
    INSERT INTO settings (key, value) VALUES (${key}, ${value})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
}

export async function getSettings(): Promise<AppSettings> {
  const kv = await readAll();
  let notify = { ...DEFAULTS.notify };
  if (kv.notify) {
    try {
      notify = { ...notify, ...JSON.parse(kv.notify) };
    } catch {
      // defekter Wert -> Defaults
    }
  }
  const intFrom = (key: string, fallback: number, min: number) => {
    const n = parseInt(kv[key] ?? "", 10);
    return Number.isFinite(n) && n >= min ? n : fallback;
  };
  return {
    pushoverToken: kv.pushoverToken ?? DEFAULTS.pushoverToken,
    pushoverUser: kv.pushoverUser ?? DEFAULTS.pushoverUser,
    eventPollSeconds: intFrom("eventPollSeconds", DEFAULTS.eventPollSeconds, 30),
    metricsPollSeconds: intFrom("metricsPollSeconds", DEFAULTS.metricsPollSeconds, 60),
    notify,
  };
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  if (patch.pushoverToken != null) await writeKey("pushoverToken", patch.pushoverToken.trim());
  if (patch.pushoverUser != null) await writeKey("pushoverUser", patch.pushoverUser.trim());
  if (patch.eventPollSeconds != null)
    await writeKey("eventPollSeconds", String(Math.max(30, Math.floor(patch.eventPollSeconds))));
  if (patch.metricsPollSeconds != null)
    await writeKey("metricsPollSeconds", String(Math.max(60, Math.floor(patch.metricsPollSeconds))));
  if (patch.notify != null) {
    const merged = { ...(await getSettings()).notify, ...patch.notify };
    await writeKey("notify", JSON.stringify(merged));
  }
  return getSettings();
}
