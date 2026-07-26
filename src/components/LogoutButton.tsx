"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function logout() {
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) throw new Error();
      router.push("/login");
      router.refresh();
    } catch {
      // Cookie besteht noch — /login würde direkt zurückleiten. Fehler zeigen
      // statt kommentarlos auf dem Dashboard zu landen.
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className="btn btn-ghost whitespace-nowrap px-3 sm:px-4"
      onClick={logout}
      disabled={busy}
      title={failed ? "Abmelden fehlgeschlagen — erneut versuchen" : undefined}
    >
      {failed ? "Erneut versuchen" : "Abmelden"}
    </button>
  );
}
