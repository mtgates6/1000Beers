import { randomUUID } from 'node:crypto';
import { db, PHOTO_BUCKET, GOAL } from '@/lib/supabase';
import { clientIp, rateLimit } from '@/lib/ratelimit';
import { memberByToken, recentBeerFor, resultLine, DEDUPE_WINDOW_SECONDS } from '@/lib/shortcut';

/**
 * Log a beer from an iOS Shortcut (or the one-tap web fallback).
 *
 * Apple exposes no iMessage API, so nothing can watch the group chat. This is
 * the closest thing: share a photo from the Messages thread to a Shortcut, and
 * it lands here in one tap.
 *
 * Responds in plain text by default so the Shortcut can drop the body straight
 * into a notification with no JSON parsing, which keeps the Shortcut itself
 * down to three actions that a non-technical person can build in two minutes.
 */

/** Plain-text response, or JSON when the caller asks for it. */
function reply(
  request: Request,
  status: number,
  text: string,
  json: Record<string, unknown> = {},
) {
  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json');

  if (wantsJson) {
    return Response.json({ message: text, ...json }, { status });
  }

  return new Response(text, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export async function POST(request: Request) {
  // The Shortcut puts the response body straight into a notification, so an
  // unhandled throw would surface as a blank 500 on someone's lock screen with
  // no clue what went wrong. Every failure has to come back as readable text.
  try {
    return await handleLog(request);
  } catch {
    return reply(request, 503, 'The site is having a moment. Your beer was not logged — try again.');
  }
}

async function handleLog(request: Request) {
  const limit = rateLimit(`shortcut:${clientIp(request)}`, 30, 60 * 60 * 1000);
  if (!limit.ok) {
    return reply(request, 429, `Easy there. Try again in ${limit.retryAfter}s.`);
  }

  // Accept the token from the query string or a form field. Shortcuts can send
  // either, and the web fallback posts a form.
  const url = new URL(request.url);
  let token = url.searchParams.get('token') ?? '';
  let photo: File | null = null;
  let caption = '';

  const contentType = request.headers.get('content-type') ?? '';

  if (contentType.includes('multipart/form-data') || contentType.includes('form-urlencoded')) {
    try {
      const form = await request.formData();
      token = (form.get('token') as string) || token;
      caption = ((form.get('caption') as string) ?? '').trim().slice(0, 280);
      const file = form.get('photo');
      if (file instanceof File && file.size > 0) photo = file;
    } catch {
      return reply(request, 400, 'Could not read that request.');
    }
  } else if (contentType.includes('application/json')) {
    try {
      const body = await request.json();
      token = body.token || token;
      caption = (body.caption ?? '').trim().slice(0, 280);
    } catch {
      // A Shortcut with no body at all is fine — the token is in the URL.
    }
  }

  if (!token) {
    return reply(request, 401, 'No token. Open the site and tap "Add to my phone" to set this up.');
  }

  const member = await memberByToken(token);
  if (!member) {
    return reply(
      request,
      401,
      'That link is not valid any more. Open the site and get a fresh one from Setup.',
    );
  }

  // Absorb a double-fire without creating a second beer.
  const recent = await recentBeerFor(member.id);
  if (recent) {
    return reply(request, 200, resultLine(recent.beer_number, GOAL), {
      number: recent.beer_number,
      duplicate: true,
    });
  }

  // Photos are optional here, unlike the web logger. Most people run the
  // Shortcut without one; anyone who wants pictures flips it on in the Shortcut.
  let photoPath: string | null = null;

  if (photo) {
    if (photo.size > 12 * 1024 * 1024) {
      return reply(request, 413, 'That photo is too big.');
    }

    const type = photo.type.toLowerCase();
    if (!type.startsWith('image/')) {
      return reply(request, 400, 'That attachment is not an image.');
    }

    const extension = type.split('/')[1]?.replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
    const now = new Date();
    const folder = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const path = `${folder}/${randomUUID()}.${extension}`;

    const { error: uploadError } = await db()
      .storage.from(PHOTO_BUCKET)
      .upload(path, await photo.arrayBuffer(), { contentType: type, upsert: false });

    if (uploadError) {
      // Losing the photo should not lose the beer — log it without one and say so.
      photoPath = null;
    } else {
      photoPath = path;
    }
  }

  const { data, error } = await db().rpc('log_beer', {
    p_member: member.id,
    p_photo: photoPath,
    p_caption: caption || null,
    p_drank_at: null,
    p_idem: null,
    p_source: 'shortcut',
  });

  if (error) {
    return reply(request, 500, 'Could not log that beer. Try the website.');
  }

  const beer = Array.isArray(data) ? data[0] : data;
  const number: number = beer?.beer_number ?? 0;

  return reply(request, 200, resultLine(number, GOAL), {
    number,
    goal: GOAL,
    remaining: Math.max(0, GOAL - number),
    name: member.name,
    photoSaved: Boolean(photoPath),
  });
}

/**
 * GET is deliberately not a logging action.
 *
 * Safari and iOS preload links, and Shortcuts retry on failure, so a GET that
 * mutates would produce phantom beers. It reports status instead; the one-tap
 * web fallback at /q/[token] renders a button that POSTs.
 */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token') ?? '';

  let member = null;
  try {
    member = token ? await memberByToken(token) : null;
  } catch {
    return reply(request, 503, 'The site is having a moment. Try again shortly.');
  }

  if (!member) {
    return reply(request, 401, 'Not a valid link.');
  }

  return reply(
    request,
    200,
    `Ready to log beers as ${member.name}. Send a POST to this URL. ` +
      `(Repeat sends within ${DEDUPE_WINDOW_SECONDS}s count once.)`,
    { name: member.name, ready: true },
  );
}
