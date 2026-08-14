import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { db, PHOTO_BUCKET } from '@/lib/supabase';
import { clientIp, rateLimit } from '@/lib/ratelimit';

/**
 * Step 1 of logging a beer: mint a signed upload URL.
 *
 * The photo never passes through this server. Vercel caps serverless request
 * bodies at 4.5MB, which a phone photo can exceed whenever the client-side
 * resize is skipped (an undecodable HEIC, for example) -- and that failure
 * would only appear on someone else's phone, in a bar, at midnight. Uploading
 * straight to Supabase Storage sidesteps the cap entirely while keeping beer
 * numbering server-side in step 2.
 */
export async function POST(request: Request) {
  const limit = rateLimit(`upload:${clientIp(request)}`, 20, 60 * 60 * 1000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: `Easy there. Try again in ${limit.retryAfter}s.` },
      { status: 429, headers: { 'retry-after': String(limit.retryAfter) } },
    );
  }

  let body: { extension?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  // Whitelist the extension: it lands in a storage path, so never trust it raw.
  const requested = (body.extension ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const allowed = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'gif'];
  const extension = allowed.includes(requested) ? requested : 'jpg';

  // Foldered by month so the storage browser stays navigable at 1000 photos.
  const now = new Date();
  const folder = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const path = `${folder}/${randomUUID()}.${extension}`;

  const { data, error } = await db().storage.from(PHOTO_BUCKET).createSignedUploadUrl(path);

  if (error || !data) {
    return NextResponse.json(
      { error: 'Could not start the upload. Is the storage bucket set up?' },
      { status: 500 },
    );
  }

  return NextResponse.json({ path, token: data.token, signedUrl: data.signedUrl });
}
