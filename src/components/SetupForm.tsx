"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export default function SetupForm({ requireToken = false }: { requireToken?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordRepeat, setPasswordRepeat] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (password !== passwordRepeat) {
      setError("Die Passwörter stimmen nicht überein");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, setupToken }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "Einrichtung fehlgeschlagen");
        setLoading(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Netzwerkfehler – bitte erneut versuchen");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="setup-email" className="label">
          E-Mail
        </label>
        <input
          id="setup-email"
          type="email"
          className="input"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor="setup-password" className="label">
          Passwort
        </label>
        <input
          id="setup-password"
          type="password"
          className="input"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor="setup-password-repeat" className="label">
          Passwort wiederholen
        </label>
        <input
          id="setup-password-repeat"
          type="password"
          className="input"
          autoComplete="new-password"
          required
          minLength={8}
          value={passwordRepeat}
          onChange={(e) => setPasswordRepeat(e.target.value)}
        />
      </div>
      {requireToken && (
        <div>
          <label htmlFor="setup-token" className="label">
            Setup-Token
          </label>
          <input
            id="setup-token"
            type="password"
            className="input"
            autoComplete="off"
            required
            value={setupToken}
            onChange={(e) => setSetupToken(e.target.value)}
          />
          <p className="mt-1 text-xs text-muted">
            Der Wert der Umgebungsvariable SETUP_TOKEN.
          </p>
        </div>
      )}
      {error && <p className="text-sm text-critical">{error}</p>}
      <button type="submit" className="btn btn-primary w-full" disabled={loading}>
        {loading ? "Wird angelegt …" : "Account anlegen"}
      </button>
    </form>
  );
}
