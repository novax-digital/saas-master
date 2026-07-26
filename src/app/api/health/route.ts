import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Diagnose: zeigt nur, OB die Env-Variablen gesetzt sind (nie ihre Werte)
 * und ob die Datenbank erreichbar ist.
 */
export async function GET() {
  const checks: Record<string, boolean | string> = {
    APP_SECRET: !!process.env.APP_SECRET,
    CRON_SECRET: !!process.env.CRON_SECRET,
    DATABASE_URL: !!process.env.DATABASE_URL,
    db: false,
  };
  try {
    const sql = await db();
    await sql`SELECT 1`;
    checks.db = true;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Zugangsdaten aus Verbindungs-URLs in Fehlermeldungen maskieren
    checks.db = msg.replace(/:\/\/[^@\s]+@/g, "://•••@").slice(0, 300);
  }
  const ok = checks.APP_SECRET === true && checks.DATABASE_URL === true && checks.db === true;
  return NextResponse.json({ ok, ...checks }, { status: ok ? 200 : 503 });
}
