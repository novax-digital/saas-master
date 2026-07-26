import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listProjects, listEvents } from "@/lib/db";
import { parseMetrics } from "@/lib/stripe";
import { formatMoney } from "@/lib/format";
import StatTile from "@/components/StatTile";
import ProjectCard from "@/components/ProjectCard";
import EventFeed, { type EventFeedRow } from "@/components/EventFeed";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await requireUser(); // Gürtel + Hosenträger zusätzlich zum (app)-Layout
  const projects = await listProjects();

  if (projects.length === 0) {
    return (
      <div className="mx-auto max-w-md py-16">
        <div className="card text-center">
          <h1 className="text-lg font-semibold text-ink">Noch keine Projekte</h1>
          <p className="mt-2 text-sm text-ink-2">
            Verbinde dein erstes Stripe-Konto, um Kennzahlen und Ereignisse zu sehen.
          </p>
          <div className="mt-5">
            <Link href="/projects/new" className="btn btn-primary">
              + Projekt hinzufügen
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const withMetrics = projects.map((project) => ({
    project,
    metrics: parseMetrics(project),
  }));

  // Dominante Währung: häufigste metrics.currency unter den Projekten
  const currencyCounts = new Map<string, number>();
  for (const { metrics } of withMetrics) {
    if (metrics?.currency) {
      currencyCounts.set(metrics.currency, (currencyCounts.get(metrics.currency) ?? 0) + 1);
    }
  }
  let dominantCurrency: string | null = null;
  let bestCount = 0;
  for (const [currency, count] of currencyCounts) {
    if (count > bestCount) {
      bestCount = count;
      dominantCurrency = currency;
    }
  }

  let totalMrr = 0;
  let revenueToday = 0;
  let revenueMonth = 0;
  let newCustomersMonth = 0;
  let hasOtherCurrency = false;
  for (const { metrics } of withMetrics) {
    if (!metrics) continue;
    newCustomersMonth += metrics.newCustomersMonth; // Kundenzahl über alle Projekte
    if (metrics.currency == null) continue;
    if (dominantCurrency != null && metrics.currency === dominantCurrency) {
      totalMrr += metrics.mrr ?? 0;
      revenueToday += metrics.revenueToday;
      revenueMonth += metrics.revenueMonth;
    } else {
      hasOtherCurrency = true;
    }
  }

  const projectById = new Map(projects.map((p) => [p.id, p]));
  const eventRows: EventFeedRow[] = (await listEvents({ limit: 30 })).map((e) => ({
    id: e.id,
    title: e.title,
    detail: e.detail,
    created: e.created,
    projectName: projectById.get(e.project_id)?.name,
    projectIcon: projectById.get(e.project_id)?.icon ?? null,
  }));

  return (
    <div className="space-y-8">
      <section>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <div className="card col-span-2 min-w-0 md:col-span-1">
            <p className="text-xs text-muted">Gesamt-MRR</p>
            <p className="mt-1 text-3xl font-semibold text-ink sm:text-4xl">
              ≈ {formatMoney(totalMrr, dominantCurrency)}
            </p>
          </div>
          <StatTile label="Umsatz heute" value={formatMoney(revenueToday, dominantCurrency)} />
          <StatTile
            label="Umsatz diesen Monat"
            value={formatMoney(revenueMonth, dominantCurrency)}
          />
          <StatTile label="Neue Kunden (Monat)" value={String(newCustomersMonth)} />
        </div>
        {hasOtherCurrency && (
          <p className="mt-2 text-xs text-muted">ohne Projekte in anderen Währungen</p>
        )}
      </section>

      <section className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
        {withMetrics.map(({ project, metrics }) => (
          <ProjectCard
            key={project.id}
            id={project.id}
            name={project.name}
            icon={project.icon}
            accountLabel={project.stripe_account_label}
            livemode={project.livemode}
            lastError={project.last_error}
            lastSyncAt={project.last_event_sync_at}
            currency={metrics?.currency ?? null}
            mrr={metrics?.mrr ?? null}
            revenueMonth={metrics?.revenueMonth ?? null}
            activeSubscriptions={metrics?.activeSubscriptions ?? null}
          />
        ))}
      </section>

      <section>
        <h2 className="mb-3 text-base font-semibold text-ink">Letzte Ereignisse</h2>
        <div className="card">
          <EventFeed rows={eventRows} />
        </div>
      </section>
    </div>
  );
}
