import 'server-only';
import { db, type BeerWithMember, type Member } from './supabase';

/**
 * Every read the app does. Centralised so pages, API routes and the OG image
 * cannot drift into slightly different definitions of "the current total".
 */

const BEER_SELECT = `
  id, member_id, beer_number, photo_path, caption, drank_at, created_at, deleted_at, source,
  member:members ( id, name, emoji )
`;

/**
 * The full live log, oldest first.
 *
 * Deliberately unpaginated: the whole point is that it tops out at ~1000 rows,
 * and having the complete set in memory lets stats and badges be pure
 * functions over one array instead of a pile of aggregate queries.
 */
export async function allBeers(): Promise<BeerWithMember[]> {
  const { data, error } = await db()
    .from('beers')
    .select(BEER_SELECT)
    .is('deleted_at', null)
    .order('beer_number', { ascending: true });

  if (error) throw new Error(`Failed to load beers: ${error.message}`);
  return (data ?? []) as unknown as BeerWithMember[];
}

/** Most recent beers, newest first — for the home strip and the wall. */
export async function recentBeers(limit: number, offset = 0): Promise<BeerWithMember[]> {
  const { data, error } = await db()
    .from('beers')
    .select(BEER_SELECT)
    .is('deleted_at', null)
    .order('drank_at', { ascending: false })
    .order('beer_number', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw new Error(`Failed to load beers: ${error.message}`);
  return (data ?? []) as unknown as BeerWithMember[];
}

/** Cheap count for the polling endpoint — no rows transferred. */
export async function beerCount(): Promise<number> {
  const { count, error } = await db()
    .from('beers')
    .select('id', { count: 'exact', head: true })
    .is('deleted_at', null);

  if (error) throw new Error(`Failed to count beers: ${error.message}`);
  return count ?? 0;
}

export async function allMembers(): Promise<Member[]> {
  const { data, error } = await db().from('members').select('*').order('name');
  if (error) throw new Error(`Failed to load members: ${error.message}`);
  return (data ?? []) as Member[];
}

export async function memberById(id: string): Promise<Member | null> {
  const { data } = await db().from('members').select('*').eq('id', id).maybeSingle();
  return (data as Member) ?? null;
}

/** Soft-deleted beers, for the admin restore list. */
export async function deletedBeers(limit = 50): Promise<BeerWithMember[]> {
  const { data, error } = await db()
    .from('beers')
    .select(BEER_SELECT)
    .not('deleted_at', 'is', null)
    .order('deleted_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Failed to load deleted beers: ${error.message}`);
  return (data ?? []) as unknown as BeerWithMember[];
}
