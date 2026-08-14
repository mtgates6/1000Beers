import { NextResponse } from 'next/server';
import { db, PHOTO_BUCKET, GOAL } from '@/lib/supabase';
import { clientIp, rateLimit } from '@/lib/ratelimit';
import { MILESTONES } from '@/lib/stats';

/**
 * Step 2 of logging a beer: record it and assign its number.
 *
 * Runs only after the photo is safely in storage, so a failed upload never
 * consumes a beer number.
 */
export async function POST(request: Request) {
  const limit = rateLimit(`log:${clientIp(request)}`, 15, 60 * 60 * 1000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: `That is a lot of beers very fast. Try again in ${limit.retryAfter}s.` },
      { status: 429, headers: { 'retry-after': String(limit.retryAfter) } },
    );
  }

  let body: {
    memberId?: string;
    photoPath?: string;
    caption?: string;
    drankAt?: string;
    idempotencyKey?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const { memberId, photoPath } = body;
  if (!memberId || !photoPath) {
    return NextResponse.json({ error: 'Missing who drank it or the photo.' }, { status: 400 });
  }

  const supabase = db();

  // Verify the photo actually exists. Without this, a crafted request could
  // create beers with no image and leave gaps in the wall.
  const folder = photoPath.includes('/') ? photoPath.slice(0, photoPath.lastIndexOf('/')) : '';
  const filename = photoPath.slice(photoPath.lastIndexOf('/') + 1);
  const { data: found } = await supabase.storage
    .from(PHOTO_BUCKET)
    .list(folder, { search: filename, limit: 1 });

  if (!found || found.length === 0) {
    return NextResponse.json({ error: 'That photo did not finish uploading.' }, { status: 400 });
  }

  // A date in the future poisons pace and projected-finish maths permanently.
  let drankAt: string | null = null;
  if (body.drankAt) {
    const parsed = new Date(body.drankAt);
    if (Number.isNaN(parsed.getTime())) {
      return NextResponse.json({ error: 'That date does not look right.' }, { status: 400 });
    }
    // Small grace window for clock skew between phone and server.
    if (parsed.getTime() > Date.now() + 5 * 60 * 1000) {
      return NextResponse.json({ error: 'You cannot log a beer from the future.' }, { status: 400 });
    }
    drankAt = parsed.toISOString();
  }

  const caption = (body.caption ?? '').trim().slice(0, 280);

  const { data, error } = await supabase.rpc('log_beer', {
    p_member: memberId,
    p_photo: photoPath,
    p_caption: caption || null,
    p_drank_at: drankAt,
    p_idem: body.idempotencyKey ?? null,
  });

  if (error) {
    if (error.code === '23503') {
      return NextResponse.json({ error: 'That person is not in the group yet.' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Could not log that beer.' }, { status: 500 });
  }

  const beer = Array.isArray(data) ? data[0] : data;
  const number: number = beer?.beer_number ?? 0;

  return NextResponse.json({
    beer,
    number,
    isMilestone: MILESTONES.includes(number) || number === GOAL,
    goal: GOAL,
  });
}
