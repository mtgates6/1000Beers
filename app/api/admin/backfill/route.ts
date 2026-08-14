import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { db, PHOTO_BUCKET } from '@/lib/supabase';
import { displayName, isValidName, slugify } from '@/lib/me';

/**
 * Bulk import of beers already drunk, one photo at a time from the browser.
 *
 * The client uploads each photo to storage first (same signed-URL path as a
 * normal log), then posts the metadata here. Doing it per-photo rather than as
 * one big batch keeps every request well inside the serverless timeout and
 * lets a partial failure retry just the rows that did not land.
 */
export async function POST(request: Request) {
  try {
    await requireAdmin();
  } catch (response) {
    return response as Response;
  }

  let body: { memberId?: string; memberName?: string; photoPath?: string; drankAt?: string; caption?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  if (!body.photoPath) {
    return NextResponse.json({ error: 'Missing photo.' }, { status: 400 });
  }

  const supabase = db();
  let memberId = body.memberId;

  // Allow typing a new name straight into the backfill grid, so importing
  // someone's history does not require creating them elsewhere first.
  if (!memberId && body.memberName) {
    if (!isValidName(body.memberName)) {
      return NextResponse.json({ error: 'That name will not work.' }, { status: 400 });
    }
    const slug = slugify(body.memberName);
    const { data: existing } = await supabase
      .from('members')
      .select('id')
      .eq('slug', slug)
      .maybeSingle();

    if (existing) {
      memberId = existing.id;
    } else {
      const { data, error } = await supabase
        .from('members')
        .insert({ name: displayName(body.memberName), slug })
        .select('id')
        .single();
      if (error || !data) {
        return NextResponse.json({ error: 'Could not create that person.' }, { status: 500 });
      }
      memberId = data.id;
    }
  }

  if (!memberId) {
    return NextResponse.json({ error: 'Pick who drank it.' }, { status: 400 });
  }

  const folder = body.photoPath.includes('/')
    ? body.photoPath.slice(0, body.photoPath.lastIndexOf('/'))
    : '';
  const filename = body.photoPath.slice(body.photoPath.lastIndexOf('/') + 1);
  const { data: found } = await supabase.storage
    .from(PHOTO_BUCKET)
    .list(folder, { search: filename, limit: 1 });

  if (!found || found.length === 0) {
    return NextResponse.json({ error: 'That photo did not finish uploading.' }, { status: 400 });
  }

  let drankAt: string | null = null;
  if (body.drankAt) {
    const parsed = new Date(body.drankAt);
    if (Number.isNaN(parsed.getTime())) {
      return NextResponse.json({ error: 'That date does not look right.' }, { status: 400 });
    }
    if (parsed.getTime() > Date.now() + 5 * 60 * 1000) {
      return NextResponse.json({ error: 'That date is in the future.' }, { status: 400 });
    }
    drankAt = parsed.toISOString();
  }

  const { data, error } = await supabase.rpc('log_beer', {
    p_member: memberId,
    p_photo: body.photoPath,
    p_caption: (body.caption ?? '').trim().slice(0, 280) || null,
    p_drank_at: drankAt,
    p_idem: null,
  });

  if (error) {
    return NextResponse.json({ error: 'Could not import that beer.' }, { status: 500 });
  }

  const beer = Array.isArray(data) ? data[0] : data;
  // Numbering is fixed up by a single `renumber` call once the batch is done:
  // backfilled beers arrive in whatever order you happen to enter them, so
  // their positions only become correct once they are all in.
  return NextResponse.json({ ok: true, beer });
}
