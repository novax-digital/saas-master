import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getProject, listEvents, listDailyRevenue } from "@/lib/db";
import { parseMetrics } from "@/lib/stripe";
import { formatMoney, formatRelative, lastNDays } from "@/lib/format";
import StatTile from "@/components/StatTile";
import EventFeed, { type EventFeedRow } from "@/components/EventFeed";
import SyncButton from "@/components/SyncButton";
import RevenueChart, { type RevenuePoint } from "@/components/RevenueChart";
import ProjectIcon from "@/components/ProjectIcon";

export const dynamic = "force-dynamic";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireUser(); // Gürtel + Hosenträger zusätzlich zum (app)-Layout
  const { id } = await params;
  const projectId = Number(id);
  if (!Number.isInteger(projectId)) notFound();
  const project = await getProject(projectId);
  if (!project) notFound();

  const metrics = parseMetrics(project);

  let chartData: RevenuePoint[] = [];
  if (metrics) {
    const amountByDay = new Map<string, number>();
    for (const row of await listDailyRevenue(project.id, 62)) {
      if (row.currency === metrics.currency) amountByDay.set(row.day, row.amount);
    }
    chartData = lastNDays(30).map((day) => ({ day, amount: amountByDay.get(day) ?? 0 }));
  }

  const eventRows: EventFeedRow[] = (
    await listEvents({ projectId: project.id, limit: 50 })
  ).map(
    (e) => ({
      id: e.id,
      title: e.title,
      detail: e.detail,
      created: e.created,
    })
  );

  const balanceAvailable =
    metrics?.currency != null ? metrics.balanceAvailable[metrics.currency] ?? 0 : 0;
  const balancePending =
    metrics?.currency != null ? metrics.balancePending[metrics.currency] ?? 0 : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <ProjectIcon icon={project.icon} name={project.name} size={40} />
          <h1 className="min-w-0 break-words text-2xl font-semibold text-ink">
            {project.name}
          </h1>
          {project.stripe_account_label && (
            <span className="text-muted">{project.stripe_account_label}</span>
          )}
          {project.livemode === 0 && (
            <span className="rounded-full border border-warning/40 px-2 py-0.5 text-xs text-warning">
              Testmodus
            </span>
          )}
        </div>
        <div className="flex items-start gap-2">
          <SyncButton projectId={project.id} />
          <Link href={`/projects/${project.id}/edit`} className="btn btn-ghost">
            Bearbeiten
          </Link>
        </div>
      </div>

      {project.last_error && (
        <div className="card border-critical/40 text-critical">
          Sync-Fehler: {project.last_error}
        </div>
      )}

      {!metrics ? (
        <div className="card">
          <p className="text-sm text-ink-2">
            Noch keine Daten — der erste Sync läuft oder ist fehlgeschlagen.
          </p>
          <div className="mt-4">
            <SyncButton projectId={project.id} />
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-5">
            <StatTile
              label="MRR"
              value={metrics.mrr != null ? `≈ ${formatMoney(metrics.mrr, metrics.currency)}` : "—"}
              sub={
                `${metrics.activeSubscriptions} aktive Abos` +
                (metrics.trialingSubscriptions > 0
                  ? ` · ${metrics.trialingSubscriptions} im Test`
                  : "")
              }
            />
            <StatTile
              label="Umsatz heute"
              value={formatMoney(metrics.revenueToday, metrics.currency)}
            />
            <StatTile
              label="Umsatz diesen Monat"
              value={formatMoney(metrics.revenueMonth, metrics.currency)}
            />
            <StatTile label="Neue Kunden (Monat)" value={String(metrics.newCustomersMonth)} />
            <StatTile
              label="Guthaben verfügbar"
              value={formatMoney(balanceAvailable, metrics.currency)}
              sub={`ausstehend: ${formatMoney(balancePending, metrics.currency)}`}
            />
          </div>

          <div className="card">
            <h2 className="text-base font-semibold text-ink">Umsatz — letzte 30 Tage</h2>
            <div className="mt-4">
              <RevenueChart data={chartData} currency={metrics.currency ?? "eur"} />
            </div>
            {metrics.truncated.length > 0 && (
              <p className="mt-2 text-xs text-muted">
                Einzelne Werte sind wegen Seitenlimits Untergrenzen (≥).
              </p>
            )}
          </div>
        </>
      )}

      <div className="card">
        <h2 className="text-base font-semibold text-ink">Ereignisse</h2>
        <div className="mt-3">
          <EventFeed rows={eventRows} />
        </div>
      </div>

      {project.last_event_sync_at != null && (
        <p className="text-xs text-muted">
          Letzter Sync: {formatRelative(project.last_event_sync_at)}
        </p>
      )}
    </div>
  );
}
