import { formatRelative } from "@/lib/format";
import ProjectIcon from "./ProjectIcon";

export interface EventFeedRow {
  id: string;
  title: string;
  detail: string | null;
  created: number;
  projectName?: string;
  /** Projekt-Icon (data-URL) — nur im projektübergreifenden Feed gesetzt. */
  projectIcon?: string | null;
}

export default function EventFeed({ rows }: { rows: EventFeedRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted">Noch keine Ereignisse.</p>;
  }

  return (
    <ul className="divide-y divide-border-soft">
      {rows.map((row) => (
        <li key={row.id} className="flex items-start justify-between gap-4 py-2.5">
          {row.projectName != null && (
            <ProjectIcon
              icon={row.projectIcon ?? null}
              name={row.projectName}
              size={20}
              className="mt-0.5"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm text-ink">{row.title}</p>
            {row.detail && (
              <p className="mt-0.5 break-words text-xs text-ink-2">{row.detail}</p>
            )}
          </div>
          {/* Projektname ellipsiert, Zeit bleibt immer sichtbar */}
          <p className="flex min-w-0 max-w-[45%] items-baseline justify-end gap-1 text-right text-xs text-muted">
            {row.projectName && (
              <span className="truncate">{row.projectName} ·</span>
            )}
            <span className="whitespace-nowrap">{formatRelative(row.created)}</span>
          </p>
        </li>
      ))}
    </ul>
  );
}
