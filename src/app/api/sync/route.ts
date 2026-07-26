import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { syncAllDue } from "@/lib/sync";

/** Entfernt Key-Fragmente (auch maskierte) aus Fehlermeldungen, bevor sie an den Client gehen. */
function sanitizeError(error: string | undefined): string | undefined {
  return error?.replace(/\b[sr]k_\S+/g, "•••");
}

export async function POST() {
  const user = await requireApiUser();
  if (!user) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });

  const results = await syncAllDue({ force: true });
  return NextResponse.json(
    results.map((r) => ({ ...r, error: sanitizeError(r.error) }))
  );
}
