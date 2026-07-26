"use client";

import { useState, type FormEvent, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import ProjectIcon from "./ProjectIcon";

interface Props {
  /** Gesetzt = Bearbeiten-Modus. */
  projectId?: number;
  initialName?: string;
  initialIcon?: string | null;
}

/** Liest ein Bild ein und normalisiert es auf ein 128-px-PNG (data-URL). */
async function fileToIconDataUrl(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Datei zu groß (max. 5 MB)");
  }
  const rawDataUrl: string = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Datei konnte nicht gelesen werden"));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Bild konnte nicht geladen werden"));
    image.src = rawDataUrl;
  });
  if (!img.width || !img.height) {
    throw new Error("Bildgröße konnte nicht erkannt werden");
  }
  const SIZE = 128;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas nicht verfügbar");
  const scale = Math.min(SIZE / img.width, SIZE / img.height);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  ctx.drawImage(img, (SIZE - w) / 2, (SIZE - h) / 2, w, h);
  return canvas.toDataURL("image/png");
}

interface ApiResponse {
  ok?: boolean;
  id?: number;
  error?: string;
}

/** Formular zum Anlegen (POST /api/projects) bzw. Bearbeiten (PATCH /api/projects/{id}). */
export default function ProjectForm({ projectId, initialName, initialIcon }: Props) {
  const router = useRouter();
  const isEdit = projectId != null;

  const [name, setName] = useState(initialName ?? "");
  const [stripeKey, setStripeKey] = useState("");
  // undefined = unverändert, null = entfernen, String = neues Icon
  const [iconState, setIconState] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const iconPreview = iconState === undefined ? (initialIcon ?? null) : iconState;

  async function handleIconChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // gleiche Datei erneut wählbar
    if (!file) return;
    setError(null);
    try {
      setIconState(await fileToIconDataUrl(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Icon konnte nicht verarbeitet werden");
    }
  }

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
            ? {
                name: trimmedName,
                ...(key ? { stripeKey: key } : {}),
                ...(iconState !== undefined ? { iconDataUrl: iconState } : {}),
              }
            : {
                name: trimmedName,
                stripeKey: key,
                ...(typeof iconState === "string" ? { iconDataUrl: iconState } : {}),
              }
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
          <span className="label">Icon (optional)</span>
          <div className="flex flex-wrap items-center gap-3">
            <ProjectIcon icon={iconPreview} name={name || "?"} size={40} />
            <label className="btn btn-ghost cursor-pointer">
              Bild wählen
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={handleIconChange}
                disabled={busy}
              />
            </label>
            {iconPreview && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setIconState(null)}
                disabled={busy}
              >
                Entfernen
              </button>
            )}
          </div>
          <p className="mt-1.5 text-xs text-muted">
            Wird automatisch auf 128 px verkleinert und erscheint in Kacheln, Feed und
            Push-Nachrichten.
          </p>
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
