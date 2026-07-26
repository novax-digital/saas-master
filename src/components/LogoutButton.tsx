"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Auch bei Netzwerkfehlern zur Login-Seite wechseln
    } finally {
      router.push("/login");
    }
  }

  return (
    <button type="button" className="btn btn-ghost" onClick={logout} disabled={busy}>
      Abmelden
    </button>
  );
}
