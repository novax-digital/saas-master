import "server-only";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getUserByEmail, getUserById, type UserRow } from "./db";

const COOKIE_NAME = "sm_session";
const SESSION_DAYS = 30;

function getJwtSecret(): Uint8Array {
  const secret = process.env.APP_SECRET;
  if (!secret) throw new Error("APP_SECRET fehlt (.env.local)");
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** Prüft E-Mail + Passwort und liefert den User oder null. */
export async function authenticate(email: string, password: string): Promise<UserRow | null> {
  const user = await getUserByEmail(email);
  if (!user) {
    // Timing-Angriffe nicht trivial machen
    await bcrypt.compare(password, "$2a$12$C6UzMDM.H6dfI/f/IKcEeO7lZ0lXO4XG3Kp9aJPjZKQO3pDDF1RBS");
    return null;
  }
  return (await verifyPassword(password, user.password_hash)) ? user : null;
}

export async function createSession(userId: number): Promise<void> {
  const token = await new SignJWT({ sub: String(userId) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(getJwtSecret());
  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 3600,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

/** User-ID aus dem Session-Cookie oder null. */
export async function getSessionUserId(): Promise<number | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtSecret(), { algorithms: ["HS256"] });
    const id = parseInt(String(payload.sub), 10);
    return Number.isFinite(id) ? id : null;
  } catch {
    return null;
  }
}

async function getSessionUser(): Promise<UserRow | null> {
  const id = await getSessionUserId();
  if (id == null) return null;
  const user = await getUserById(id);
  return user ?? null;
}

/** Für Seiten: leitet ohne gültige Session nach /login um. */
export async function requireUser(): Promise<UserRow> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

/** Für API-Routen: liefert den User oder null (Route antwortet dann 401). */
export async function requireApiUser(): Promise<UserRow | null> {
  return getSessionUser();
}
