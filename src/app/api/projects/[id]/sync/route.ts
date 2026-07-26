import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { syncProject } from "@/lib/sync";

export const maxDuration = 120;

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireApiUser();
  if (!user) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });

  const { id } = await params;
  // Fehler sind bereits in recordError() von Key-Fragmenten bereinigt.
  const outcome = await syncProject(Number(id));
  // Auch bei ok: false HTTP 200 — der Fehler steckt im Outcome.
  return NextResponse.json(outcome);
}
