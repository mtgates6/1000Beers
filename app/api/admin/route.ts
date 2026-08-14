import { NextResponse } from 'next/server';
import { ADMIN_COOKIE, adminCookieOptions, checkPasscode, createAdminToken, isAdmin } from '@/lib/admin-auth';
import { clientIp, rateLimit } from '@/lib/ratelimit';

/** Unlock admin mode. */
export async function POST(request: Request) {
  // Tighter limit here than elsewhere: this is the one endpoint worth guessing at.
  const limit = rateLimit(`admin:${clientIp(request)}`, 10, 15 * 60 * 1000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: `Too many attempts. Try again in ${limit.retryAfter}s.` },
      { status: 429 },
    );
  }

  let body: { passcode?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  if (!checkPasscode(body.passcode ?? '')) {
    return NextResponse.json({ error: 'Wrong passcode.' }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE, await createAdminToken(), adminCookieOptions);
  return response;
}

/** Lock admin mode again. */
export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE, '', { ...adminCookieOptions, maxAge: 0 });
  return response;
}

export async function GET() {
  return NextResponse.json({ admin: await isAdmin() });
}
