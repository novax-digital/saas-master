"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

/** Spiegelt AppSettings aus src/lib/settings — hier lokal, damit nichts aus lib/settings in den Client-Bundle gelangt. */
export interface SettingsFormValues {
  pushoverToken: string;
  pushoverUser: string;
  eventPollSeconds: number;
  metricsPollSeconds: number;
  notify: Record<string, boolean>;
}

interface Props {
  initial: SettingsFormValues;
  notifyLabels: Record<string, string>;
}

interface StatusMsg {
  ok: boolean;
  text: string;
}

export default function SettingsForm({ initial, notifyLabels }: Props) {
  const router = useRouter();
  const [token, setToken] = useState(initial.pushoverToken);
  const [userKey, setUserKey] = useState(initial.pushoverUser);
  const [eventPoll, setEventPoll] = useState(String(initial.eventPollSeconds));
  const [metricsPoll, setMetricsPoll] = useState(String(initial.metricsPollSeconds));
  const [notify, setNotify] = useState<Record<string, boolean>>({ ...initial.notify });
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testMsg, setTestMsg] = useState<StatusMsg | null>(null);
  const [saveMsg, setSaveMsg] = useState<StatusMsg | null>(null);

  async function sendTest() {
    if (!token.trim() || !userKey.trim()) {
      setTestMsg({ ok: false, text: "Bitte API-Token und User Key eingeben." });
      return;
    }
    setTesting(true);
    setTestMsg(null);
    try {
      const res = await fetch("/api/settings/test-push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Aktuelle Feldwerte mitschicken — auch ungespeichert testbar.
        body: JSON.stringify({ token, user: userKey }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (res.ok && data?.ok) {
        setTestMsg({ ok: true, text: "Test-Push gesendet — prüfe dein Handy." });
      } else {
        setTestMsg({ ok: false, text: data?.error ?? "Test-Push fehlgeschlagen." });
      }
    } catch {
      setTestMsg({ ok: false, text: "Netzwerkfehler beim Test-Push." });
    } finally {
      setTesting(false);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const ev = parseInt(eventPoll, 10);
    const mv = parseInt(metricsPoll, 10);
    if (!Number.isFinite(ev) || ev < 30 || !Number.isFinite(mv) || mv < 60) {
      setSaveMsg({
        ok: false,
        text: "Bitte gültige Intervalle angeben (min. 30 bzw. 60 Sekunden).",
      });
      return;
    }
    setSaving(true);
    setSaveMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pushoverToken: token,
          pushoverUser: userKey,
          eventPollSeconds: eventPoll,
          metricsPollSeconds: metricsPoll,
          notify,
        }),
      });
      if (res.ok) {
        // Serverseitig geklemmte Werte zurückspiegeln, damit die Anzeige
        // nicht vom gespeicherten Zustand abweicht.
        const saved = (await res.json().catch(() => null)) as SettingsFormValues | null;
        if (saved) {
          setToken(saved.pushoverToken);
          setUserKey(saved.pushoverUser);
          setEventPoll(String(saved.eventPollSeconds));
          setMetricsPoll(String(saved.metricsPollSeconds));
          setNotify({ ...saved.notify });
        }
        setSaveMsg({ ok: true, text: "Gespeichert." });
        router.refresh();
      } else {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setSaveMsg({ ok: false, text: data?.error ?? "Speichern fehlgeschlagen." });
      }
    } catch {
      setSaveMsg({ ok: false, text: "Netzwerkfehler beim Speichern." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <section className="card">
        <h2 className="text-lg font-medium">Pushover</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="pushover-token">
              API-Token der Application
            </label>
            <input
              id="pushover-token"
              className="input"
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="pushover-user">
              User Key
            </label>
            <input
              id="pushover-user"
              className="input"
              type="password"
              autoComplete="off"
              value={userKey}
              onChange={(e) => setUserKey(e.target.value)}
            />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={sendTest}
            disabled={testing}
          >
            {testing ? "Sende …" : "Test-Push senden"}
          </button>
          {testMsg && (
            <p className={`text-sm ${testMsg.ok ? "text-good" : "text-critical"}`}>
              {testMsg.text}
            </p>
          )}
        </div>
      </section>

      <section className="card">
        <h2 className="text-lg font-medium">Sync-Intervalle</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="event-poll">
              Ereignis-Abgleich (Sekunden, min. 30)
            </label>
            <input
              id="event-poll"
              className="input"
              type="number"
              min={30}
              step={1}
              value={eventPoll}
              onChange={(e) => setEventPoll(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="metrics-poll">
              Kennzahlen-Abgleich (Sekunden, min. 60)
            </label>
            <input
              id="metrics-poll"
              className="input"
              type="number"
              min={60}
              step={1}
              value={metricsPoll}
              onChange={(e) => setMetricsPoll(e.target.value)}
            />
          </div>
        </div>
      </section>

      <section className="card">
        <h2 className="text-lg font-medium">Benachrichtigungen</h2>
        <div className="mt-4 space-y-2">
          {Object.entries(notifyLabels).map(([key, label]) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-3 text-sm text-ink-2"
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-accent"
                checked={notify[key] ?? true}
                onChange={(e) =>
                  setNotify((prev) => ({ ...prev, [key]: e.target.checked }))
                }
              />
              {label}
            </label>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Speichere …" : "Speichern"}
        </button>
        {saveMsg && (
          <p className={`text-sm ${saveMsg.ok ? "text-good" : "text-critical"}`}>
            {saveMsg.text}
          </p>
        )}
      </div>
    </form>
  );
}
