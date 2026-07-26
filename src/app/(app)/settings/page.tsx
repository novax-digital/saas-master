import { requireUser } from "@/lib/auth";
import { getSettings, NOTIFY_LABELS } from "@/lib/settings";
import { listPushLog } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import SettingsForm from "@/components/SettingsForm";

export default async function SettingsPage() {
  await requireUser();
  const settings = await getSettings();
  const pushLog = await listPushLog(10);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Einstellungen</h1>

      <SettingsForm initial={settings} notifyLabels={NOTIFY_LABELS} />

      <section className="card">
        <h2 className="text-lg font-medium">Pushover einrichten</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-ink-2">
          <li>
            Konto auf{" "}
            <a
              href="https://pushover.net"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              pushover.net
            </a>{" "}
            anlegen und die Pushover-App aufs Handy laden.
          </li>
          <li>
            Unter{" "}
            <a
              href="https://pushover.net/apps"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              „Your Applications“
            </a>{" "}
            eine Application registrieren und deren API-Token hier eintragen.
          </li>
          <li>
            Den User Key von der{" "}
            <a
              href="https://pushover.net"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Pushover-Startseite
            </a>{" "}
            hier eintragen.
          </li>
        </ol>
      </section>

      <section className="card">
        <h2 className="text-lg font-medium">Push-Protokoll</h2>
        {pushLog.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Noch keine Push-Nachrichten versendet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="text-left text-muted">
                  <th className="py-1.5 pr-4 font-medium">Zeit</th>
                  <th className="py-1.5 pr-4 font-medium">Titel</th>
                  <th className="py-1.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {pushLog.map((row) => (
                  <tr key={row.id} className="border-t border-border-soft">
                    <td className="whitespace-nowrap py-1.5 pr-4 text-ink-2">
                      {formatDateTime(row.created_at)}
                    </td>
                    <td className="py-1.5 pr-4 text-ink-2">{row.title}</td>
                    <td className="py-1.5">
                      {row.ok ? (
                        <span className="text-good">OK</span>
                      ) : (
                        <span className="text-xs text-critical">{row.error ?? "Fehler"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
