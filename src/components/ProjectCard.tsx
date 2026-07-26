import Link from "next/link";
import { formatMoney, formatRelative } from "@/lib/format";
import ProjectIcon from "./ProjectIcon";

export interface ProjectCardProps {
  id: number;
  name: string;
  icon: string | null;
  accountLabel: string | null;
  livemode: number;
  lastError: string | null;
  lastSyncAt: number | null;
  /** Primärwährung aus den Metrics — null, wenn noch keine Daten. */
  currency: string | null;
  mrr: number | null;
  revenueMonth: number | null;
  activeSubscriptions: number | null;
}

export default function ProjectCard({
  id,
  name,
  icon,
  accountLabel,
  livemode,
  lastError,
  lastSyncAt,
  currency,
  mrr,
  revenueMonth,
  activeSubscriptions,
}: ProjectCardProps) {
  return (
    <Link
      href={`/projects/${id}`}
      className="card block transition hover:border-white/20 active:border-white/20"
    >
      <div className="flex flex-wrap items-center gap-2">
        <ProjectIcon icon={icon} name={name} size={28} />
        <span className="max-w-full truncate font-medium text-ink">{name}</span>
        {accountLabel && <span className="text-xs text-muted">{accountLabel}</span>}
        {livemode === 0 && (
          <span className="rounded-full border border-warning/40 px-2 py-0.5 text-xs text-warning">
            Testmodus
          </span>
        )}
      </div>
      {lastError && <p className="mt-1 text-xs text-critical">Sync-Fehler</p>}
      <dl className="mt-4 space-y-1.5 text-sm">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted">MRR</dt>
          <dd className="text-ink-2">{mrr != null ? `≈ ${formatMoney(mrr, currency)}` : "—"}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted">Umsatz Monat</dt>
          <dd className="text-ink-2">
            {revenueMonth != null ? formatMoney(revenueMonth, currency) : "—"}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted">Aktive Abos</dt>
          <dd className="text-ink-2">
            {activeSubscriptions != null ? String(activeSubscriptions) : "—"}
          </dd>
        </div>
      </dl>
      <p className="mt-4 text-xs text-muted">
        Sync: {lastSyncAt != null ? formatRelative(lastSyncAt) : "noch nie"}
      </p>
    </Link>
  );
}
