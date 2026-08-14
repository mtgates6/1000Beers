/**
 * "Who am I" handling. Shared by client and server, so no secrets here.
 *
 * This is explicitly NOT authentication. The cookie holds a member id as a
 * convenience so you do not retype your name every visit; anyone can change it
 * and that is fine. Real enforcement only exists for admin actions.
 */

export const ME_COOKIE = 'beers_me';
export const ME_MAX_AGE = 60 * 60 * 24 * 90; // 90 days

/**
 * Normalises a typed name into a lookup key, so "Matt", "matt" and " Matt "
 * from three different devices all land on one person instead of splitting
 * someone's count three ways.
 */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 40);
}

export function isValidName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length >= 1 && trimmed.length <= 30 && slugify(trimmed).length > 0;
}

/** Tidy up capitalisation without mangling names like "McDonald" or "JT". */
export function displayName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  if (trimmed !== trimmed.toLowerCase()) return trimmed;
  return trimmed.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}
