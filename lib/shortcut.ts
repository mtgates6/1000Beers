import 'server-only';
import { db } from './supabase';

/**
 * Shared logic for the iOS Shortcut / quick-log path.
 *
 * There is no cookie and no login here -- a Shortcut is just an HTTP request
 * from a phone -- so a per-member token in the URL is what identifies who is
 * drinking.
 */

/** Seconds within which a repeat log from the same person is treated as a retry. */
export const DEDUPE_WINDOW_SECONDS = 15;

export type TokenMember = { id: string; name: string; emoji: string | null };

/** Resolves a shortcut token to its member, or null if it does not exist. */
export async function memberByToken(token: string): Promise<TokenMember | null> {
  // Reject anything that is not a UUID before hitting the database: Postgres
  // raises a type error on a malformed uuid comparison rather than returning
  // no rows, which would surface as a 500 instead of a clean 401.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
    return null;
  }

  const { data } = await db()
    .from('members')
    .select('id, name, emoji')
    .eq('shortcut_token', token)
    .maybeSingle();

  return (data as TokenMember) ?? null;
}

/**
 * The beer this member logged in the last few seconds, if any.
 *
 * Shortcuts have no client-generated idempotency key to lean on, and they do
 * re-fire on a flaky connection -- so a short server-side window absorbs the
 * retry. Narrow enough that a genuinely quick second beer still counts.
 */
export async function recentBeerFor(memberId: string): Promise<{ beer_number: number } | null> {
  const since = new Date(Date.now() - DEDUPE_WINDOW_SECONDS * 1000).toISOString();

  const { data } = await db()
    .from('beers')
    .select('beer_number')
    .eq('member_id', memberId)
    .is('deleted_at', null)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as { beer_number: number }) ?? null;
}

export { resultLine } from './shared';
