import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { db } from '@/lib/supabase';
import { ME_COOKIE } from '@/lib/me';
import { clientIp, rateLimit } from '@/lib/ratelimit';

/**
 * Fetch or regenerate the current person's shortcut token, for the setup page.
 *
 * Identified by the `beers_me` cookie, which is a preference rather than a
 * credential -- anyone could set it to someone else's id. That is the same
 * trust model the rest of the site runs on (anyone can log a beer as anyone),
 * so this adds no new exposure. Regenerate exists for when a link has been
 * shared somewhere it should not have been.
 */

async function currentMemberId(): Promise<string | null> {
  const id = (await cookies()).get(ME_COOKIE)?.value;
  if (!id) return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}

export async function GET() {
  const memberId = await currentMemberId();
  if (!memberId) {
    return NextResponse.json({ error: 'Tell us your name first.' }, { status: 401 });
  }

  const { data } = await db()
    .from('members')
    .select('id, name, emoji, shortcut_token')
    .eq('id', memberId)
    .maybeSingle();

  if (!data) {
    return NextResponse.json({ error: 'We do not know who you are.' }, { status: 404 });
  }

  return NextResponse.json({ member: data });
}

/** Issues a new token, invalidating the old link. */
export async function POST(request: Request) {
  const limit = rateLimit(`token:${clientIp(request)}`, 10, 60 * 60 * 1000);
  if (!limit.ok) {
    return NextResponse.json({ error: 'Slow down a moment.' }, { status: 429 });
  }

  const memberId = await currentMemberId();
  if (!memberId) {
    return NextResponse.json({ error: 'Tell us your name first.' }, { status: 401 });
  }

  const { data, error } = await db()
    .from('members')
    .update({ shortcut_token: crypto.randomUUID() })
    .eq('id', memberId)
    .select('id, name, emoji, shortcut_token')
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json({ error: 'Could not make a new link.' }, { status: 500 });
  }

  return NextResponse.json({ member: data });
}
