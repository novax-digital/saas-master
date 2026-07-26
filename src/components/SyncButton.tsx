"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

interface Props {
  projectId?: number;
}

export default function SyncButton({ projectId }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sync() {
    setBusy(true);
    setError(null);
    try {
      const url = projectId != null ? `/api/projects/${projectId}/sync` : "/api/sync";
      const res = await fetch(url, { method: "POST" });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!res.ok || data?.ok === false) {
        setError(data?.error || "Sync fehlgeschlagen");
      }
    } catch {
      setError("Sync fehlgeschlagen");
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  return (
    <div className="inline-flex flex-col gap-1">
      <button type="button" className="btn btn-ghost" onClick={sync} disabled={busy}>
        {busy ? "Synce …" : "Jetzt syncen"}
      </button>
      {error && <p className="text-xs text-critical">{error}</p>}
    </div>
  );
}
