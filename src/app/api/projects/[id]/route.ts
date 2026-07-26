import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { db, getProject } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { validateStripeKey } from "@/lib/stripe";
import { syncProject, sanitizeStripeError } from "@/lib/sync";

export const maxDuration = 120;

/** Entfernt Key-Fragmente (auch maskierte) aus Fehlermeldungen, bevor sie an den Client gehen. */
function sanitizeErrorMessage(e: unknown): string {
  return sanitizeStripeError(e instanceof Error ? e.message : String(e));
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireApiUser();
  if (!user) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });

  const { id: idStr } = await params;
  const id = Number(idStr);
  const project = Number.isFinite(id) ? await getProject(id) : undefined;
  if (!project) {
    return NextResponse.json({ error: "Projekt nicht gefunden" }, { status: 404 });
  }

  let body: { name?: unknown; stripeKey?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Request-Body" }, { status: 400 });
  }

  let name: string | undefined;
  if (body.name != null) {
    name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      return NextResponse.json({ error: "Bitte einen Namen angeben" }, { status: 400 });
    }
  }

  const stripeKey = typeof body.stripeKey === "string" ? body.stripeKey.trim() : "";
  let keyUpdate: { enc: string; label: string; livemode: boolean } | null = null;
  if (stripeKey) {
    if (!stripeKey.startsWith("sk_") && !stripeKey.startsWith("rk_")) {
      return NextResponse.json(
        { error: "Bitte einen Secret- oder Restricted-Key (sk_… / rk_…) verwenden" },
        { status: 400 }
      );
    }
    try {
      const { label, livemode } = await validateStripeKey(stripeKey);
      keyUpdate = { enc: encryptSecret(stripeKey), label, livemode };
    } catch (e) {
      return NextResponse.json(
        { error: `Stripe-Key ungültig oder keine Berechtigung: ${sanitizeErrorMessage(e)}` },
        { status: 400 }
      );
    }
  }

  const sql = await db();
  await sql.begin(async (tx) => {
    if (name != null) {
      await tx`UPDATE projects SET name = ${name} WHERE id = ${id}`;
    }
    if (keyUpdate) {
      // Konto-Reset: der nächste Sync macht einen sauberen Erstimport ohne Push-Flut.
      await tx`DELETE FROM events WHERE project_id = ${id}`;
      await tx`DELETE FROM daily_revenue WHERE project_id = ${id}`;
      await tx`
        UPDATE projects
        SET stripe_key_enc = ${keyUpdate.enc},
            stripe_account_label = ${keyUpdate.label || null},
            livemode = ${keyUpdate.livemode ? 1 : 0},
            last_event_created = NULL, last_event_sync_at = NULL,
            metrics_json = NULL, metrics_synced_at = NULL, last_error = NULL
        WHERE id = ${id}`;
    }
  });

  if (keyUpdate) {
    try {
      await syncProject(id);
    } catch (e) {
      console.error(`[projects] Sync nach Key-Wechsel für Projekt ${id} fehlgeschlagen:`, e);
    }
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireApiUser();
  if (!user) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });

  const { id: idStr } = await params;
  const id = Number(idStr);
  const project = Number.isFinite(id) ? await getProject(id) : undefined;
  if (!project) {
    return NextResponse.json({ error: "Projekt nicht gefunden" }, { status: 404 });
  }

  // Foreign-Key-CASCADE räumt Events & Tagesumsätze mit ab.
  const sql = await db();
  await sql`DELETE FROM projects WHERE id = ${id}`;

  return NextResponse.json({ ok: true });
}
