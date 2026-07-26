import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { syncAllDue } from "@/lib/sync";

export const maxDuration = 300;

export async function POST() {
  const user = await requireApiUser();
  if (!user) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });

  // Fehler sind bereits in recordError() von Key-Fragmenten bereinigt.
  const results = await syncAllDue({ force: true });
  return NextResponse.json(results);
}
