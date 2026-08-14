import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-side Supabase client using the service role key.
 *
 * This key bypasses RLS, and RLS is enabled with no policies, so this is the
 * ONLY way anything reads or writes the database. That is deliberate: it means
 * the admin checks in our route handlers are the real gate, rather than
 * decoration that anyone could route around by talking to Supabase directly.
 *
 * The `server-only` import above makes the build fail loudly if this module is
 * ever pulled into a client component, which would leak the key to browsers.
 * Types and the photo URL helper live in lib/shared.ts for that reason.
 */

let cached: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (cached) return cached;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      'Missing Supabase config. Set NEXT_PUBLIC_SUPABASE_URL and ' +
        'SUPABASE_SERVICE_ROLE_KEY (see README).',
    );
  }

  cached = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}

/** Timezone that decides what counts as "a day" for streaks and daily stats. */
export const GROUP_TZ = process.env.GROUP_TZ ?? 'America/New_York';

export { GOAL, PHOTO_BUCKET, photoUrl } from './shared';
export type { Beer, BeerWithMember, Member } from './shared';
