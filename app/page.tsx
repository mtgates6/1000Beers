import Link from 'next/link';
import { LiveCounter } from '@/components/LiveCounter';
import { BeerCard } from '@/components/BeerCard';
import { SetupNotice } from '@/components/SetupNotice';
import { allBeers } from '@/lib/data';
import { GOAL, GROUP_TZ } from '@/lib/supabase';
import { describeFinish, groupStats, milestones } from '@/lib/stats';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let beers;
  try {
    beers = await allBeers();
  } catch (error) {
    // Almost always "Supabase isn't set up yet" on a fresh clone.
    return <SetupNotice message={error instanceof Error ? error.message : undefined} />;
  }

  const stats = groupStats(beers, GOAL, GROUP_TZ);
  const marks = milestones(beers, GOAL);
  const recent = [...beers].sort((a, b) => b.drank_at.localeCompare(a.drank_at)).slice(0, 6);
  const finish = describeFinish(stats.projectedFinish);

  return (
    <div className="space-y-6 py-4">
      <section className="card p-5 sm:p-6">
        <LiveCounter initialTotal={stats.total} goal={GOAL} />
      </section>

      <Link href="/log" className="btn-primary w-full py-4 text-lg">
        🍺 Log a beer
      </Link>

      {stats.total > 0 && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Pace" value={`${stats.pace!.toFixed(1)}/day`} />
          <Stat label="On track for" value={finish ?? 'Done!'} />
          <Stat label="Days in" value={String(stats.daysElapsed)} />
          <Stat
            label="Best day"
            value={stats.biggestDay ? `${stats.biggestDay.count} beers` : '—'}
          />
        </section>
      )}

      <section className="card p-5">
        <h2 className="stat-label mb-4">Milestones</h2>
        <ol className="space-y-2.5">
          {marks.map((mark) => (
            <li key={mark.number} className="flex items-center gap-3">
              <span
                className={`numerals w-14 shrink-0 rounded-lg px-2 py-1 text-center text-sm font-bold ${
                  mark.reached ? 'bg-amber text-night' : 'bg-oak/70 text-ash'
                }`}
              >
                {mark.number}
              </span>
              {mark.reached && mark.by ? (
                <span className="min-w-0 truncate text-sm">
                  <span className="font-semibold">
                    {mark.by.emoji ?? '🍺'} {mark.by.name}
                  </span>
                  <span className="text-ash">
                    {' '}
                    · {new Date(mark.at!).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </span>
              ) : (
                <span className="text-sm text-ash/70">
                  {stats.total > 0
                    ? `${(mark.number - stats.total).toLocaleString()} away`
                    : 'Not yet'}
                </span>
              )}
            </li>
          ))}
        </ol>
      </section>

      {recent.length > 0 && (
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="stat-label">Latest</h2>
            <Link href="/wall" className="text-sm text-ash transition hover:text-pour">
              See the wall →
            </Link>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {recent.map((beer, i) => (
              <BeerCard key={beer.id} beer={beer} priority={i < 3} />
            ))}
          </div>
        </section>
      )}

      {stats.total === 0 && (
        <p className="card p-8 text-center text-ash">
          Nothing logged yet. Someone has to go first.
        </p>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-3.5">
      <p className="stat-label">{label}</p>
      <p className="numerals mt-1 truncate text-lg font-bold">{value}</p>
    </div>
  );
}
