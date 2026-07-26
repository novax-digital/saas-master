import { NextResponse } from "next/server";
import { createUser, getUserByEmail, getUserCount } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  if ((await getUserCount()) > 0) {
    return NextResponse.json({ error: "Setup bereits abgeschlossen" }, { status: 403 });
  }

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    // ungültiges JSON -> Validierung unten schlägt fehl
  }
  const { email, password, setupToken } = (body ?? {}) as {
    email?: unknown;
    password?: unknown;
    setupToken?: unknown;
  };

  // Schützt das Zeitfenster zwischen Deploy und Ersteinrichtung: Ist SETUP_TOKEN
  // gesetzt, kann sich niemand ohne diesen Wert als Erster zum Admin machen.
  const requiredToken = process.env.SETUP_TOKEN;
  if (requiredToken && setupToken !== requiredToken) {
    return NextResponse.json({ error: "Ungültiger Setup-Token" }, { status: 403 });
  }

  if (typeof email !== "string" || !EMAIL_RE.test(email.trim())) {
    return NextResponse.json(
      { error: "Bitte eine gültige E-Mail-Adresse angeben" },
      { status: 400 }
    );
  }
  if (typeof password !== "string" || password.length < 8) {
    return NextResponse.json(
      { error: "Das Passwort muss mindestens 8 Zeichen lang sein" },
      { status: 400 }
    );
  }

  const passwordHash = await hashPassword(password);
  await createUser(email, passwordHash);
  const user = await getUserByEmail(email);
  if (!user) {
    return NextResponse.json(
      { error: "Account konnte nicht angelegt werden" },
      { status: 500 }
    );
  }

  await createSession(user.id);
  return NextResponse.json({ ok: true });
}
