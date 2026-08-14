/**
 * Types and helpers safe for both the browser and the server.
 *
 * Kept separate from lib/supabase.ts because that module holds the service
 * role key and is marked `server-only`. Client components need the beer types
 * and the photo URL helper, and importing them from there would drag the
 * privileged client into the browser bundle.
 */

export const PHOTO_BUCKET = 'beers';

/** The target. Bump it if the group decides to run it back. */
export const GOAL = Number(process.env.NEXT_PUBLIC_GOAL ?? 1000);

/** Public URL for a stored photo path. The bucket is public-read. */
export function photoUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  return `${base}/storage/v1/object/public/${PHOTO_BUCKET}/${path}`;
}

/**
 * The line a Shortcut shows in its notification after logging.
 *
 * Lives here rather than in lib/shortcut.ts so it can be unit tested without
 * dragging in the server-only database module.
 */
export function resultLine(number: number, goal: number): string {
  const remaining = goal - number;
  if (remaining <= 0) return `🍺 #${number} — that's all of them. Done. 🏁`;
  return `🍺 #${number} · ${remaining.toLocaleString()} to go`;
}

export type Member = {
  id: string;
  name: string;
  slug: string;
  emoji: string | null;
  created_at: string;
};

export type Beer = {
  id: string;
  member_id: string;
  beer_number: number;
  /** Null for beers logged from a phone Shortcut without a picture. */
  photo_path: string | null;
  /** 'web' or 'shortcut'. */
  source?: string;
  caption: string | null;
  drank_at: string;
  created_at: string;
  deleted_at: string | null;
};

/** A beer joined with who drank it — the shape every page actually renders. */
export type BeerWithMember = Beer & { member: Pick<Member, 'id' | 'name' | 'emoji'> };
