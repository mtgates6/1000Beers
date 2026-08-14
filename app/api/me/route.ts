import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { ME_COOKIE, ME_MAX_AGE, displayName, isValidName, slugify } from '@/lib/me';
import { clientIp, rateLimit } from '@/lib/ratelimit';

/**
 * Claim an identity by typing a name. Not a login — see lib/me.ts.
 *
 * Returns `{ conflict: true }` when the name already exists and the caller has
 * not confirmed it is them, so the UI can ask rather than silently merging two
 * different people's counts into one.
 */
export async function POST(request: Request) {
  const limit = rateLimit(`me:${clientIp(request)}`, 20, 60 * 60 * 1000);
  if (!limit.ok) {
    return NextResponse.json({ error: 'Slow down a moment.' }, { status: 429 });
  }

  let body: { name?: string; confirmExisting?: boolean; emoji?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const raw = (body.name ?? '').trim();
  if (!isValidName(raw)) {
    return NextResponse.json(
      { error: 'Names need to be 1-30 characters and contain a letter or number.' },
      { status: 400 },
    );
  }

  const slug = slugify(raw);
  const name = displayName(raw);
  const supabase = db();

  const { data: existing } = await supabase
    .from('members')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();

  if (existing && !body.confirmExisting) {
    // Same slug, and the caller has not said "yes that's me". Ask first.
    return NextResponse.json({ conflict: true, member: existing });
  }

  let member = existing;

  if (!member) {
    const { data, error } = await supabase
      .from('members')
      .insert({ name, slug, emoji: body.emoji ?? null })
      .select()
      .single();

    if (error) {
      // Someone with the same name raced us between the lookup and the insert.
      if (error.code === '23505') {
        const { data: raced } = await supabase
          .from('members')
          .select('*')
          .eq('slug', slug)
          .maybeSingle();
        member = raced;
      } else {
        return NextResponse.json({ error: 'Could not save that name.' }, { status: 500 });
      }
    } else {
      member = data;
    }
  }

  if (!member) {
    return NextResponse.json({ error: 'Could not save that name.' }, { status: 500 });
  }

  const response = NextResponse.json({ member });
  response.cookies.set(ME_COOKIE, member.id, {
    // Not httpOnly on purpose: it is a preference, not a credential, and the
    // client reads it to pre-fill the log form.
    httpOnly: false,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: ME_MAX_AGE,
  });
  return response;
}

/** Distinct name suggestion when someone says "no, I'm a different Matt". */
export async function GET() {
  const { data } = await db().from('members').select('id, name, emoji').order('name');
  return NextResponse.json({ members: data ?? [] });
}
