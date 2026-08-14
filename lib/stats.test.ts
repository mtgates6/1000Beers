import { describe, expect, it } from 'vitest';
import type { BeerWithMember } from './shared';
import {
  conversions,
  describeFinish,
  drinkingDay,
  groupStats,
  milestones,
  standings,
} from './stats';
import { badgesByMember } from './badges';
import { slugify, displayName, isValidName } from './me';
import { resultLine } from './shared';

const TZ = 'America/New_York';

let counter = 0;

/** `at` is an ISO string; UTC unless a zone is given. */
function beer(name: string, at: string, number?: number): BeerWithMember {
  counter += 1;
  const id = `beer-${counter}`;
  return {
    id,
    member_id: `member-${name}`,
    beer_number: number ?? counter,
    photo_path: `${id}.jpg`,
    caption: null,
    drank_at: at,
    created_at: at,
    deleted_at: null,
    member: { id: `member-${name}`, name, emoji: null },
  };
}

describe('drinkingDay', () => {
  it('buckets an evening beer on its own calendar day', () => {
    // 9pm Eastern on 12 March.
    expect(drinkingDay('2026-03-13T01:00:00Z', TZ)).toBe('2026-03-12');
  });

  it('counts a 1am beer against the night before', () => {
    // 1:30am Eastern on 13 March is still the night of the 12th. Without this,
    // every streak the group earns after midnight would silently break.
    expect(drinkingDay('2026-03-13T05:30:00Z', TZ)).toBe('2026-03-12');
  });

  it('rolls over to a new day at 4am', () => {
    // 4:30am Eastern counts as the new day.
    expect(drinkingDay('2026-03-13T08:30:00Z', TZ)).toBe('2026-03-13');
  });

  it('respects the configured timezone', () => {
    // The same instant is a different drinking day in Sydney.
    const instant = '2026-03-13T05:30:00Z';
    expect(drinkingDay(instant, TZ)).toBe('2026-03-12');
    expect(drinkingDay(instant, 'Australia/Sydney')).toBe('2026-03-13');
  });
});

describe('groupStats', () => {
  it('reports an empty state without dividing by zero', () => {
    const stats = groupStats([], 1000, TZ);
    expect(stats.total).toBe(0);
    expect(stats.pace).toBeNull();
    expect(stats.projectedFinish).toBeNull();
    expect(stats.percent).toBe(0);
  });

  it('computes pace and remaining', () => {
    const beers = [
      beer('Matt', '2026-03-01T20:00:00Z'),
      beer('Matt', '2026-03-02T20:00:00Z'),
      beer('Sam', '2026-03-03T20:00:00Z'),
      beer('Sam', '2026-03-04T20:00:00Z'),
    ];
    // Pretend "now" is the 4th, so 4 beers across 4 days = 1/day.
    const stats = groupStats(beers, 1000, TZ, new Date('2026-03-04T23:00:00Z'));

    expect(stats.total).toBe(4);
    expect(stats.remaining).toBe(996);
    expect(stats.pace).toBeCloseTo(1, 5);
    expect(stats.daysActive).toBe(4);
  });

  it('finds the biggest day', () => {
    const beers = [
      beer('Matt', '2026-03-01T20:00:00Z'),
      beer('Matt', '2026-03-02T20:00:00Z'),
      beer('Sam', '2026-03-02T21:00:00Z'),
      beer('Sam', '2026-03-02T22:00:00Z'),
    ];
    const stats = groupStats(beers, 1000, TZ, new Date('2026-03-03T12:00:00Z'));
    expect(stats.biggestDay).toEqual({ day: '2026-03-02', count: 3 });
  });

  it('tracks the longest streak across consecutive nights', () => {
    const beers = [
      beer('Matt', '2026-03-01T20:00:00Z'),
      beer('Matt', '2026-03-02T20:00:00Z'),
      beer('Matt', '2026-03-03T20:00:00Z'),
      // Gap, then a single day.
      beer('Matt', '2026-03-09T20:00:00Z'),
    ];
    const stats = groupStats(beers, 1000, TZ, new Date('2026-03-09T23:00:00Z'));
    expect(stats.longestStreak).toBe(3);
  });

  it('counts a post-midnight beer as extending the streak, not breaking it', () => {
    const beers = [
      beer('Matt', '2026-03-01T20:00:00Z'), // evening of the 1st
      beer('Matt', '2026-03-03T02:00:00Z'), // 9pm on the 2nd, Eastern
      beer('Matt', '2026-03-04T05:30:00Z'), // 12:30am on the 4th = night of the 3rd
    ];
    const stats = groupStats(beers, 1000, TZ, new Date('2026-03-04T12:00:00Z'));
    expect(stats.longestStreak).toBe(3);
  });

  it('does not report a stale streak as current', () => {
    const beers = [
      beer('Matt', '2026-01-01T20:00:00Z'),
      beer('Matt', '2026-01-02T20:00:00Z'),
    ];
    // Months later, that streak is history.
    const stats = groupStats(beers, 1000, TZ, new Date('2026-06-01T12:00:00Z'));
    expect(stats.longestStreak).toBe(2);
    expect(stats.currentStreak).toBe(0);
  });

  it('projects a finish date from the current pace', () => {
    const beers = Array.from({ length: 10 }, (_, i) =>
      beer('Matt', `2026-03-0${(i % 9) + 1}T20:00:00Z`),
    );
    const stats = groupStats(beers, 1000, TZ, new Date('2026-03-10T12:00:00Z'));
    expect(stats.projectedFinish).toBeInstanceOf(Date);
    expect(stats.projectedFinish!.getTime()).toBeGreaterThan(Date.parse('2026-03-10'));
  });

  it('caps percent at 100 when the group overshoots the goal', () => {
    const beers = Array.from({ length: 12 }, () => beer('Matt', '2026-03-01T20:00:00Z'));
    const stats = groupStats(beers, 10, TZ, new Date('2026-03-02T12:00:00Z'));
    expect(stats.percent).toBe(100);
    expect(stats.remaining).toBe(0);
    expect(stats.projectedFinish).toBeNull();
  });
});

describe('standings', () => {
  it('ranks by count and gives ties the same rank', () => {
    const beers = [
      beer('Matt', '2026-03-01T20:00:00Z'),
      beer('Matt', '2026-03-01T21:00:00Z'),
      beer('Matt', '2026-03-01T22:00:00Z'),
      beer('Sam', '2026-03-01T20:00:00Z'),
      beer('Alex', '2026-03-01T20:00:00Z'),
    ];
    const table = standings(beers);

    expect(table[0]).toMatchObject({ name: 'Matt', count: 3, rank: 1 });
    // Sam and Alex are both on 1, so both are 2nd.
    expect(table[1].rank).toBe(2);
    expect(table[2].rank).toBe(2);
    expect(table[0].share).toBeCloseTo(0.6, 5);
  });

  it('returns nothing for an empty log', () => {
    expect(standings([])).toEqual([]);
  });
});

describe('milestones', () => {
  it('credits whoever landed each milestone beer', () => {
    const beers = [beer('Matt', '2026-03-01T20:00:00Z', 1), beer('Sam', '2026-03-02T20:00:00Z', 100)];
    const marks = milestones(beers, 1000);

    expect(marks.find((m) => m.number === 1)?.by?.name).toBe('Matt');
    expect(marks.find((m) => m.number === 100)?.by?.name).toBe('Sam');
    expect(marks.find((m) => m.number === 250)?.reached).toBe(false);
  });

  it('never lists a milestone beyond the goal', () => {
    const marks = milestones([], 300);
    expect(marks.every((m) => m.number <= 300)).toBe(true);
    expect(marks.some((m) => m.number === 300)).toBe(true);
  });
});

describe('badges', () => {
  it('awards First Blood and Iron Liver', () => {
    const beers = [
      beer('Matt', '2026-03-01T20:00:00Z', 1),
      beer('Matt', '2026-03-01T21:00:00Z', 2),
      beer('Matt', '2026-03-01T22:00:00Z', 3),
      beer('Matt', '2026-03-01T23:00:00Z', 4),
      beer('Matt', '2026-03-02T00:30:00Z', 5),
    ];
    const earned = badgesByMember(beers, 1000, TZ).get('member-Matt') ?? [];
    const keys = earned.map((b) => b.key);

    expect(keys).toContain('firstBlood');
    // All five land on the same drinking night, including the 00:30 one.
    expect(keys).toContain('ironLiver');
  });

  it('awards Night Owl only for beers between 2 and 5am', () => {
    const owl = [beer('Matt', '2026-03-02T08:00:00Z')]; // 3am Eastern
    const notOwl = [beer('Sam', '2026-03-02T02:00:00Z')]; // 9pm Eastern

    expect(
      (badgesByMember(owl, 1000, TZ).get('member-Matt') ?? []).map((b) => b.key),
    ).toContain('nightOwl');
    expect(
      (badgesByMember(notOwl, 1000, TZ).get('member-Sam') ?? []).map((b) => b.key),
    ).not.toContain('nightOwl');
  });

  it('gives the crown to a sole leader but not to a tie', () => {
    const tied = [
      beer('Matt', '2026-03-01T20:00:00Z'),
      beer('Sam', '2026-03-01T20:00:00Z'),
    ];
    const badges = badgesByMember(tied, 1000, TZ);
    expect((badges.get('member-Matt') ?? []).map((b) => b.key)).not.toContain('pacesetter');

    const clear = [...tied, beer('Matt', '2026-03-02T20:00:00Z')];
    expect(
      (badgesByMember(clear, 1000, TZ).get('member-Matt') ?? []).map((b) => b.key),
    ).toContain('pacesetter');
  });
});

describe('name handling', () => {
  it('maps casing and spacing variants onto one person', () => {
    expect(slugify('Matt')).toBe(slugify('matt'));
    expect(slugify('  Matt ')).toBe(slugify('Matt'));
    expect(slugify('Matt G')).toBe('mattg');
  });

  it('keeps genuinely different names apart', () => {
    expect(slugify('Matt')).not.toBe(slugify('Mat'));
  });

  it('rejects names that are only punctuation', () => {
    expect(isValidName('...')).toBe(false);
    expect(isValidName('')).toBe(false);
    expect(isValidName('Matt')).toBe(true);
  });

  it('title-cases lowercase input but leaves deliberate casing alone', () => {
    expect(displayName('matt')).toBe('Matt');
    expect(displayName('McDonald')).toBe('McDonald');
    expect(displayName('JT')).toBe('JT');
  });
});

describe('shortcut result line', () => {
  it('shows the number and what is left', () => {
    expect(resultLine(348, 1000)).toBe('🍺 #348 · 652 to go');
  });

  it('celebrates rather than saying 0 to go on the last beer', () => {
    expect(resultLine(1000, 1000)).toContain("that's all of them");
    expect(resultLine(1000, 1000)).not.toContain('0 to go');
  });

  it('does not go negative past the goal', () => {
    expect(resultLine(1001, 1000)).not.toContain('-1');
  });

  it('groups thousands so the number stays readable', () => {
    expect(resultLine(1, 2000)).toBe('🍺 #1 · 1,999 to go');
  });
});

describe('conversions and formatting', () => {
  it('scales with the count', () => {
    const units = conversions(100);
    expect(units.litres).toBeCloseTo(35.5, 1);
    expect(units.calories).toBe(15000);
    expect(units.gallons).toBeGreaterThan(0);
  });

  it('describes a finish date as a month and year', () => {
    expect(describeFinish(new Date('2027-03-15T00:00:00Z'))).toBe('March 2027');
    expect(describeFinish(null)).toBeNull();
  });
});
