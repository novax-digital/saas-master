interface Props {
  label: string;
  value: string;
  sub?: string;
}

export default function StatTile({ label, value, sub }: Props) {
  return (
    <div className="card min-w-0">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold text-ink sm:text-2xl">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </div>
  );
}
