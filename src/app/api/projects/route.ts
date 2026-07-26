import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { db, now } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { validateStripeKey } from "@/lib/stripe";
import { syncProject, sanitizeStripeError } from "@/lib/sync";
import { validateIconDataUrl } from "@/lib/icon";

export const maxDuration = 120;

/** Entfernt Key-Fragmente (auch maskierte) aus Fehlermeldungen, bevor sie an den Client gehen. */
function sanitizeErrorMessage(e: unknown): string {
  return sanitizeStripeError(e instanceof Error ? e.message : String(e));
}

export async function POST(request: Request) {
  const user = await requireApiUser();
  if (!user) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });

  let body: { name?: unknown; stripeKey?: unknown; iconDataUrl?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Request-Body" }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const stripeKey = typeof body.stripeKey === "string" ? body.stripeKey.trim() : "";
  const icon = typeof body.iconDataUrl === "string" && body.iconDataUrl ? body.iconDataUrl : null;

  if (!name) {
    return NextResponse.json({ error: "Bitte einen Namen angeben" }, { status: 400 });
  }
  if (icon) {
    const iconError = validateIconDataUrl(icon);
    if (iconError) return NextResponse.json({ error: iconError }, { status: 400 });
  }
  if (!stripeKey.startsWith("sk_") && !stripeKey.startsWith("rk_")) {
    return NextResponse.json(
      { error: "Bitte einen Secret- oder Restricted-Key (sk_… / rk_…) verwenden" },
      { status: 400 }
    );
  }

  let label: string;
  let livemode: boolean;
  try {
    ({ label, livemode } = await validateStripeKey(stripeKey));
  } catch (e) {
    return NextResponse.json(
      { error: `Stripe-Key ungültig oder keine Berechtigung: ${sanitizeErrorMessage(e)}` },
      { status: 400 }
    );
  }

  const sql = await db();
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO projects (name, stripe_key_enc, stripe_account_label, livemode, created_at, icon)
    VALUES (${name}, ${encryptSecret(stripeKey)}, ${label || null}, ${livemode ? 1 : 0}, ${now()}, ${icon})
    RETURNING id`;
  const id = row.id;

  // Initialer Sync — Fehler hier machen die Erstellung nicht kaputt.
  try {
    await syncProject(id);
  } catch (e) {
    console.error(`[projects] Initialer Sync für Projekt ${id} fehlgeschlagen:`, e);
  }

  return NextResponse.json({ ok: true, id });
}
