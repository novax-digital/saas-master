import { NextResponse, type NextRequest } from "next/server";
import { requireApiUser } from "@/lib/auth";
import {
  NOTIFY_LABELS,
  saveSettings,
  type AppSettings,
  type NotifyKey,
} from "@/lib/settings";

export async function PUT(req: NextRequest) {
  const user = await requireApiUser();
  if (!user) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Ungültige Anfrage" }, { status: 400 });
  }

  const patch: Partial<AppSettings> = {};

  if (typeof body.pushoverToken === "string") patch.pushoverToken = body.pushoverToken;
  if (typeof body.pushoverUser === "string") patch.pushoverUser = body.pushoverUser;

  if (body.eventPollSeconds != null) {
    const n = Number(body.eventPollSeconds);
    if (Number.isFinite(n)) patch.eventPollSeconds = n;
  }
  if (body.metricsPollSeconds != null) {
    const n = Number(body.metricsPollSeconds);
    if (Number.isFinite(n)) patch.metricsPollSeconds = n;
  }

  const rawNotify = body.notify;
  if (rawNotify != null && typeof rawNotify === "object" && !Array.isArray(rawNotify)) {
    const src = rawNotify as Record<string, unknown>;
    const notify: Partial<Record<NotifyKey, boolean>> = {};
    for (const key of Object.keys(NOTIFY_LABELS) as NotifyKey[]) {
      if (key in src) notify[key] = Boolean(src[key]);
    }
    // saveSettings merged mit den bestehenden Werten — Teilobjekt ist ok.
    patch.notify = notify as AppSettings["notify"];
  }

  return NextResponse.json(await saveSettings(patch));
}
