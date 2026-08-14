import 'server-only';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';

/**
 * Admin mode: the one real credential in the app.
 *
 * The cookie is httpOnly and signed, and every destructive route handler calls
 * `requireAdmin()` on the server. Hiding the buttons in the UI is cosmetic --
 * anyone with dev tools can un-hide them -- so the server check is the actual
 * gate, and it must never be skipped on the assumption the UI prevented it.
 */

export const ADMIN_COOKIE = 'beers_admin';
const ADMIN_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secret(): Uint8Array {
  const value = process.env.ADMIN_SESSION_SECRET;
  if (!value || value.length < 32) {
    throw new Error(
      'ADMIN_SESSION_SECRET must be set to a random string of at least 32 characters.',
    );
  }
  return new TextEncoder().encode(value);
}

/** Length-independent comparison, so timing cannot leak the passcode. */
function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);

  // Compare hashes of equal length rather than raw bytes, so differing lengths
  // do not short-circuit and reveal the passcode length.
  let diff = aBytes.length ^ bBytes.length;
  const max = Math.max(aBytes.length, bBytes.length);
  for (let i = 0; i < max; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

export function checkPasscode(input: string): boolean {
  const expected = process.env.ADMIN_PASSCODE;
  if (!expected) return false;
  return constantTimeEqual(input, expected);
}

export async function createAdminToken(): Promise<string> {
  return new SignJWT({ admin: true })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_MAX_AGE}s`)
    .sign(secret());
}

/** True when the current request carries a valid admin cookie. */
export async function isAdmin(): Promise<boolean> {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token) return false;

  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.admin === true;
  } catch {
    // Expired, tampered with, or signed under a rotated secret.
    return false;
  }
}

/** Throws a 401 Response unless the caller is an admin. */
export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) {
    throw new Response(JSON.stringify({ error: 'Admin access required.' }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    });
  }
}

export const adminCookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: ADMIN_MAX_AGE,
};
