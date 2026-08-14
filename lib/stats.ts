import type { BeerWithMember } from './shared';

/**
 * All group and per-person statistics, derived from the full beer list.
 *
 * Everything here is a pure function of the rows so there is exactly one
 * source of truth, and so it can be unit tested without a database. At 1000
 * rows the cost of recomputing on each render is nil.
 */

/**
 * Hour at which one drinking day rolls into the next.
 *
 * A beer logged at 1:30am belongs to the night before. Bucketing on plain
 * calendar days would split a single night in half and silently break every
 * streak the group earns after midnight -- which, for this app, is most of them.
 */
export const DAY_ROLLOVER_HOUR = 4;

/**
 * The "drinking day" a timestamp belongs to, as a YYYY-MM-DD key in the
 * group's timezone.
 */
export function drinkingDay(iso: string, tz: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso));

  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  // 'en-CA' gives hour 24 for midnight rather than 00; normalise it.
  const hour = Number(get('hour')) % 24;
  const day = `${get('year')}-${get('month')}-${get('day')}`;

  if (hour >= DAY_ROLLOVER_HOUR) return day;

  // Before the rollover: count it against the previous calendar day.
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Days between two YYYY-MM-DD keys. */
function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export type MemberStanding = {
  id: string;
  name: string;
  emoji: string | null;
  count: number;
  share: number;
  rank: number;
};

export type GroupStats = {
  total: number;
  goal: number;
  remaining: number;
  percent: number;
  /** Beers per day since the first one. Null until there is history. */
  pace: number | null;
  /** Projected date of the final beer, or null if pace is unknown. */
  projectedFinish: Date | null;
  daysActive: number;
  daysElapsed: number;
  biggestDay: { day: string; count: number } | null;
  longestStreak: number;
  currentStreak: number;
  firstBeerAt: string | null;
  lastBeerAt: string | null;
};

export function standings(beers: BeerWithMember[]): MemberStanding[] {
  const byMember = new Map<string, MemberStanding>();

  for (const beer of beers) {
    const existing = byMember.get(beer.member_id);
    if (existing) {
      existing.count += 1;
    } else {
      byMember.set(beer.member_id, {
        id: beer.member_id,
        name: beer.member.name,
        emoji: beer.member.emoji,
        count: 1,
        share: 0,
        rank: 0,
      });
    }
  }

  const total = beers.length;
  const list = [...byMember.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  );

  let rank = 0;
  let lastCount = -1;
  list.forEach((entry, i) => {
    // Ties share a rank: two people on 40 beers are both 2nd.
    if (entry.count !== lastCount) {
      rank = i + 1;
      lastCount = entry.count;
    }
    entry.rank = rank;
    entry.share = total > 0 ? entry.count / total : 0;
  });

  return list;
}

/** Consecutive-day runs over a sorted set of drinking-day keys. */
function streaks(days: string[]): { longest: number; current: number } {
  if (days.length === 0) return { longest: 0, current: 0 };

  let longest = 1;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    run = daysBetween(days[i - 1], days[i]) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }

  return { longest, current: run };
}

export function groupStats(
  beers: BeerWithMember[],
  goal: number,
  tz: string,
  now: Date = new Date(),
): GroupStats {
  const total = beers.length;
  const base: GroupStats = {
    total,
    goal,
    remaining: Math.max(0, goal - total),
    percent: goal > 0 ? Math.min(100, (total / goal) * 100) : 0,
    pace: null,
    projectedFinish: null,
    daysActive: 0,
    daysElapsed: 0,
    biggestDay: null,
    longestStreak: 0,
    currentStreak: 0,
    firstBeerAt: null,
    lastBeerAt: null,
  };

  if (total === 0) return base;

  const sorted = [...beers].sort((a, b) => a.drank_at.localeCompare(b.drank_at));
  const first = sorted[0].drank_at;
  const last = sorted[sorted.length - 1].drank_at;

  const perDay = new Map<string, number>();
  for (const beer of sorted) {
    const day = drinkingDay(beer.drank_at, tz);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }

  const days = [...perDay.keys()].sort();
  const today = drinkingDay(now.toISOString(), tz);
  // Inclusive of the first day, so a group one day in has elapsed = 1.
  const daysElapsed = Math.max(1, daysBetween(days[0], today) + 1);
  const pace = total / daysElapsed;

  let projectedFinish: Date | null = null;
  if (base.remaining > 0 && pace > 0) {
    const daysLeft = Math.ceil(base.remaining / pace);
    // Guard against a pace so slow the date overflows the Date range.
    if (Number.isFinite(daysLeft) && daysLeft < 365_000) {
      projectedFinish = new Date(now.getTime() + daysLeft * 86_400_000);
    }
  }

  const biggest = [...perDay.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const { longest, current } = streaks(days);

  // A streak only counts as "current" if it reaches today or yesterday --
  // otherwise a run that ended in March would show as live forever.
  const gapToToday = daysBetween(days[days.length - 1], today);
  const currentStreak = gapToToday <= 1 ? current : 0;

  return {
    ...base,
    pace,
    projectedFinish,
    daysActive: days.length,
    daysElapsed,
    biggestDay: { day: biggest[0], count: biggest[1] },
    longestStreak: longest,
    currentStreak,
    firstBeerAt: first,
    lastBeerAt: last,
  };
}

/** The milestones worth throwing confetti for. */
export const MILESTONES = [1, 100, 250, 500, 750, 1000];

export type Milestone = {
  number: number;
  reached: boolean;
  by: { name: string; emoji: string | null } | null;
  at: string | null;
};

export function milestones(beers: BeerWithMember[], goal: number): Milestone[] {
  const byNumber = new Map(beers.map((b) => [b.beer_number, b]));
  const targets = MILESTONES.filter((m) => m <= goal);
  if (!targets.includes(goal)) targets.push(goal);

  return targets.map((number) => {
    const beer = byNumber.get(number);
    return {
      number,
      reached: Boolean(beer),
      by: beer ? { name: beer.member.name, emoji: beer.member.emoji } : null,
      at: beer ? beer.drank_at : null,
    };
  });
}

/**
 * Deliberately unserious unit conversions. Assumes a 12oz / 355ml beer at
 * roughly 150 calories, which is close enough for a stat nobody will fact-check.
 */
export function conversions(total: number) {
  const litres = total * 0.355;
  return {
    litres,
    gallons: litres / 3.785,
    /** Standard 15.5 gal US half-barrel keg. */
    kegs: litres / 58.67,
    /** A bathtub holds about 300 litres. */
    bathtubs: litres / 300,
    calories: total * 150,
    /** A Big Mac is 563 calories. */
    bigMacs: (total * 150) / 563,
    /** Assuming a leisurely 30 minutes per beer. */
    hoursDrinking: total * 0.5,
  };
}

/** "sometime in March 2027" — friendlier than a precise fake date. */
export function describeFinish(date: Date | null): string | null {
  if (!date) return null;
  const month = date.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
  return `${month} ${date.getUTCFullYear()}`;
}
