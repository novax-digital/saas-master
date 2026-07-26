import { NextResponse, type NextRequest } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { sendPush } from "@/lib/pushover";

export async function POST(req: NextRequest) {
  const user = await requireApiUser();
  if (!user) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as
    | { token?: unknown; user?: unknown }
    | null;
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  const userKey = typeof body?.user === "string" ? body.user.trim() : "";

  // Halbe Zugangsdaten nicht stillschweigend mit gespeicherten Werten auffüllen —
  // das ergäbe ein falsch-positives Testergebnis.
  if ((token || userKey) && !(token && userKey)) {
    return NextResponse.json(
      { ok: false, error: "Bitte API-Token und User Key gemeinsam angeben" },
      { status: 400 }
    );
  }

  const result = await sendPush(
    {
      title: "SaaS Master",
      message: "Test erfolgreich — Pushover ist verbunden! 🎉",
    },
    token && userKey ? { token, user: userKey } : undefined
  );

  // HTTP 200 auch bei ok: false — der Client wertet das PushResult aus.
  return NextResponse.json(result);
}
