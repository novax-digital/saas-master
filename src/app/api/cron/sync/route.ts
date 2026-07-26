import { NextRequest, NextResponse } from "next/server";
import { syncAllDue } from "@/lib/sync";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Wird von Vercel Cron (jede Minute, siehe vercel.json) aufgerufen.
 * Vercel schickt automatisch "Authorization: Bearer <CRON_SECRET>";
 * alternativ ist ?secret=<CRON_SECRET> erlaubt (externe Cron-Dienste).
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET ist nicht gesetzt" }, { status: 500 });
  }
  const header = req.headers.get("authorization");
  const query = req.nextUrl.searchParams.get("secret");
  if (header !== `Bearer ${secret}` && query !== secret) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }
  const results = await syncAllDue();
  return NextResponse.json({ ok: true, synced: results.length, results });
}
