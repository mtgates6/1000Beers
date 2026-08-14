'use client';

import { useCallback, useEffect, useState } from 'react';
import { ME_COOKIE } from '@/lib/me';

export type Me = { id: string; name: string; emoji: string | null } | null;

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Reads the current identity from the cookie set by /api/me.
 *
 * `members` is passed in from the server so this resolves a name without an
 * extra round trip on first paint.
 */
export function useMe(members: { id: string; name: string; emoji: string | null }[]): {
  me: Me;
  ready: boolean;
  setMe: (member: NonNullable<Me>) => void;
  clear: () => void;
} {
  const [id, setId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [override, setOverride] = useState<Me>(null);

  useEffect(() => {
    setId(readCookie(ME_COOKIE));
    setReady(true);
  }, []);

  const clear = useCallback(() => {
    document.cookie = `${ME_COOKIE}=; path=/; max-age=0`;
    setId(null);
    setOverride(null);
  }, []);

  const setMe = useCallback((member: NonNullable<Me>) => {
    setOverride(member);
    setId(member.id);
  }, []);

  const me: Me = override ?? (id ? members.find((m) => m.id === id) ?? null : null);

  return { me, ready, setMe, clear };
}
