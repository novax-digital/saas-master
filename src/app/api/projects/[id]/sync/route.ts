import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { syncProject } from "@/lib/sync";

/** Entfernt Key-Fragmente (auch maskierte) aus Fehlermeldungen, bevor sie an den Client gehen. */
function sanitizeError(error: string | undefined): string | undefined {
  return error?.replace(/\b[sr]k_\S+/g, "•••");
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireApiUser();
  if (!user) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });

  const { id } = await params;
  const outcome = await syncProject(Number(id));
  // Auch bei ok: false HTTP 200 — der Fehler steckt im Outcome.
  return NextResponse.json({ ...outcome, error: sanitizeError(outcome.error) });
}
