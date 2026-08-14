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

/**
 * `SupabaseClient` bakes the schema name into its type as a literal, so a
 * schema read from an env var widens it to `string` and no longer matches the
 * default `"public"`. The schema is a deployment choice, not something the
 * query code varies on, so the parameter is loosened here rather than threaded
 * through every call site.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, string, string>;

let cached: Db | null = null;

export function db(): Db {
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
    // Defaults to `public`. Set SUPABASE_SCHEMA=beers1000 when installing into
    // a project that already hosts another app, so this app's tables cannot
    // collide with (or worse, silently read) that app's data. Requires adding
    // the schema to Settings -> API -> Exposed schemas. See README.
    db: { schema: process.env.SUPABASE_SCHEMA ?? 'public' },
  });
  return cached;
}

/** Timezone that decides what counts as "a day" for streaks and daily stats. */
export const GROUP_TZ = process.env.GROUP_TZ ?? 'America/New_York';

export { GOAL, PHOTO_BUCKET, photoUrl } from './shared';
export type { Beer, BeerWithMember, Member } from './shared';
