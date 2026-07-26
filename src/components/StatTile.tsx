interface Props {
  label: string;
  value: string;
  sub?: string;
}

export default function StatTile({ label, value, sub }: Props) {
  return (
    <div className="card">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </div>
  );
}
