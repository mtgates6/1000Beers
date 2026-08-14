import type { BeerWithMember } from './shared';
import { drinkingDay } from './stats';

/**
 * Badges are computed from the log rather than stored, so adding a new silly
 * award later is a pure code change that applies retroactively to all history.
 */

export type Badge = {
  key: string;
  label: string;
  emoji: string;
  description: string;
};

const CATALOG = {
  firstBlood: { key: 'firstBlood', label: 'First Blood', emoji: '🩸', description: 'Drank beer #1' },
  century: { key: 'century', label: 'Century Club', emoji: '💯', description: '100 beers personally' },
  milestoneHunter: {
    key: 'milestoneHunter',
    label: 'Milestone Hunter',
    emoji: '🎯',
    description: 'Landed a milestone beer',
  },
  nightOwl: { key: 'nightOwl', label: 'Night Owl', emoji: '🦉', description: 'Logged between 2 and 5am' },
  ironLiver: { key: 'ironLiver', label: 'Iron Liver', emoji: '🫀', description: '5 or more in one day' },
  streaker: { key: 'streaker', label: 'Streaker', emoji: '🔥', description: '3 days in a row' },
  closer: { key: 'closer', label: 'The Closer', emoji: '🏁', description: 'Drank the final beer' },
  pacesetter: { key: 'pacesetter', label: 'Pacesetter', emoji: '👑', description: 'Currently in the lead' },
} satisfies Record<string, Badge>;

/** Hour of day in the group timezone, used for the Night Owl check. */
function hourIn(iso: string, tz: string): number {
  const value = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: '2-digit',
    hour12: false,
  }).format(new Date(iso));
  return Number(value) % 24;
}

export function badgesByMember(
  beers: BeerWithMember[],
  goal: number,
  tz: string,
): Map<string, Badge[]> {
  const result = new Map<string, Badge[]>();
  const byMember = new Map<string, BeerWithMember[]>();

  for (const beer of beers) {
    const list = byMember.get(beer.member_id);
    if (list) list.push(beer);
    else byMember.set(beer.member_id, [beer]);
  }

  // The leader gets a crown; ties give it to nobody, which is funnier.
  const counts = [...byMember.entries()].map(([id, list]) => [id, list.length] as const);
  const top = Math.max(0, ...counts.map(([, n]) => n));
  const leaders = counts.filter(([, n]) => n === top && n > 0);
  const soleLeader = leaders.length === 1 ? leaders[0][0] : null;

  for (const [memberId, list] of byMember) {
    const earned: Badge[] = [];
    const numbers = list.map((b) => b.beer_number);

    if (numbers.includes(1)) earned.push(CATALOG.firstBlood);
    if (list.length >= 100) earned.push(CATALOG.century);
    if (numbers.some((n) => n >= 100 && n % 100 === 0)) earned.push(CATALOG.milestoneHunter);
    if (numbers.includes(goal)) earned.push(CATALOG.closer);

    if (list.some((b) => { const h = hourIn(b.drank_at, tz); return h >= 2 && h < 5; })) {
      earned.push(CATALOG.nightOwl);
    }

    const perDay = new Map<string, number>();
    for (const beer of list) {
      const day = drinkingDay(beer.drank_at, tz);
      perDay.set(day, (perDay.get(day) ?? 0) + 1);
    }

    if ([...perDay.values()].some((n) => n >= 5)) earned.push(CATALOG.ironLiver);

    const days = [...perDay.keys()].sort();
    let run = 1;
    let longest = days.length > 0 ? 1 : 0;
    for (let i = 1; i < days.length; i++) {
      const gap =
        (Date.parse(`${days[i]}T00:00:00Z`) - Date.parse(`${days[i - 1]}T00:00:00Z`)) / 86_400_000;
      run = Math.round(gap) === 1 ? run + 1 : 1;
      longest = Math.max(longest, run);
    }
    if (longest >= 3) earned.push(CATALOG.streaker);

    if (memberId === soleLeader) earned.push(CATALOG.pacesetter);

    result.set(memberId, earned);
  }

  return result;
}

export const ALL_BADGES = Object.values(CATALOG);
