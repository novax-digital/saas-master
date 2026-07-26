"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

interface Props {
  /** Gesetzt = Bearbeiten-Modus. */
  projectId?: number;
  initialName?: string;
}

interface ApiResponse {
  ok?: boolean;
  id?: number;
  error?: string;
}

/** Formular zum Anlegen (POST /api/projects) bzw. Bearbeiten (PATCH /api/projects/{id}). */
export default function ProjectForm({ projectId, initialName }: Props) {
  const router = useRouter();
  const isEdit = projectId != null;

  const [name, setName] = useState(initialName ?? "");
  const [stripeKey, setStripeKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || deleting) return;
    setError(null);

    const trimmedName = name.trim();
    const key = stripeKey.trim();
    if (!trimmedName) {
      setError("Bitte einen Namen angeben.");
      return;
    }
    if (!isEdit && !key) {
      setError("Bitte einen Stripe-Key angeben.");
      return;
    }

    setPending(true);
    try {
      const res = await fetch(isEdit ? `/api/projects/${projectId}` : "/api/projects", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isEdit
            ? { name: trimmedName, ...(key ? { stripeKey: key } : {}) }
            : { name: trimmedName, stripeKey: key }
        ),
      });
      const data = (await res.json().catch(() => null)) as ApiResponse | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error ?? `Unbekannter Fehler (HTTP ${res.status})`);
        setPending(false);
        return;
      }
      // pending bleibt true bis zur Navigation — sonst erzeugt ein Doppelklick
      // im Erfolgsfall ein zweites Projekt.
      router.push(`/projects/${isEdit ? projectId : data.id}`);
      router.refresh();
    } catch {
      setError("Netzwerkfehler — bitte erneut versuchen.");
      setPending(false);
    }
  }

  async function handleDelete() {
    if (pending || deleting || projectId == null) return;
    if (!window.confirm("Projekt und alle importierten Daten wirklich löschen?")) return;
    setError(null);
    setDeleting(true);
    try {
      const res = await fetch(`/api/projects/${projectId}`, { method: "DELETE" });
      const data = (await res.json().catch(() => null)) as ApiResponse | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error ?? `Unbekannter Fehler (HTTP ${res.status})`);
        setDeleting(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Netzwerkfehler — bitte erneut versuchen.");
      setDeleting(false);
    }
  }

  const busy = pending || deleting;

  return (
    <div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="project-name" className="label">
            Name
          </label>
          <input
            id="project-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Mein SaaS-Projekt"
            disabled={busy}
            required
          />
        </div>

        <div>
          <label htmlFor="project-stripe-key" className="label">
            Stripe-Key
          </label>
          <input
            id="project-stripe-key"
            className="input"
            type="password"
            value={stripeKey}
            onChange={(e) => setStripeKey(e.target.value)}
            placeholder="sk_… oder rk_…"
            autoComplete="off"
            disabled={busy}
            required={!isEdit}
          />
          {isEdit && (
            <p className="mt-1.5 text-xs text-muted">
              Nur ausfüllen, um den gespeicherten Key zu ersetzen (setzt Ereignisse &
              Kennzahlen zurück).
            </p>
          )}
        </div>

        {error && <p className="text-sm text-critical">{error}</p>}

        <button type="submit" className="btn btn-primary" disabled={busy}>
          {pending
            ? stripeKey.trim()
              ? "Prüfe Stripe-Key …"
              : "Speichere …"
            : isEdit
              ? "Speichern"
              : "Projekt anlegen"}
        </button>
      </form>

      {isEdit && (
        <div className="mt-8 border-t border-border-soft pt-5">
          <h2 className="text-sm font-semibold text-critical">Gefahrenzone</h2>
          <p className="mt-1 text-xs text-muted">
            Löscht das Projekt samt aller importierten Ereignisse und Umsätze. Das lässt
            sich nicht rückgängig machen.
          </p>
          <button
            type="button"
            className="btn btn-danger mt-3"
            onClick={handleDelete}
            disabled={busy}
          >
            {deleting ? "Lösche …" : "Projekt löschen"}
          </button>
        </div>
      )}
    </div>
  );
}
