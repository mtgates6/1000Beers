import { SetupNotice } from '@/components/SetupNotice';
import { allBeers } from '@/lib/data';
import { GOAL, GROUP_TZ } from '@/lib/supabase';
import { conversions, groupStats, standings } from '@/lib/stats';
import { badgesByMember } from '@/lib/badges';

export const dynamic = 'force-dynamic';

const PODIUM = ['🥇', '🥈', '🥉'];

export default async function LeaderboardPage() {
  let beers;
  try {
    beers = await allBeers();
  } catch (error) {
    return <SetupNotice message={error instanceof Error ? error.message : undefined} />;
  }

  const table = standings(beers);
  const stats = groupStats(beers, GOAL, GROUP_TZ);
  const badges = badgesByMember(beers, GOAL, GROUP_TZ);
  const units = conversions(stats.total);
  const leader = table[0]?.count ?? 0;

  return (
    <div className="space-y-6 py-4">
      <h1 className="font-display text-3xl font-bold">Standings</h1>

      {table.length === 0 ? (
        <p className="card p-8 text-center text-ash">No beers logged yet.</p>
      ) : (
        <>
          <ol className="space-y-2.5">
            {table.map((entry) => {
              const earned = badges.get(entry.id) ?? [];
              return (
                <li key={entry.id} className="card p-4">
                  <div className="flex items-center gap-3">
                    <span className="w-8 shrink-0 text-center text-lg">
                      {entry.rank <= 3 ? (
                        PODIUM[entry.rank - 1]
                      ) : (
                        <span className="numerals text-sm font-bold text-ash">{entry.rank}</span>
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">
                        {entry.emoji ?? '🍺'} {entry.name}
                      </p>
                      {/* Bars scale against the leader, not the total, so the
                          field stays readable once one person pulls ahead. */}
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-oak">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber to-pour"
                          style={{ width: `${leader > 0 ? (entry.count / leader) * 100 : 0}%` }}
                        />
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="numerals text-2xl font-black">{entry.count}</p>
                      <p className="text-[11px] text-ash">{(entry.share * 100).toFixed(0)}%</p>
                    </div>
                  </div>

                  {earned.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5 pl-11">
                      {earned.map((badge) => (
                        <span
                          key={badge.key}
                          title={badge.description}
                          className="rounded-full border border-oak bg-night/50 px-2 py-0.5 text-[11px] text-ash"
                        >
                          {badge.emoji} {badge.label}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          <section className="card p-5">
            <h2 className="stat-label mb-4">The damage</h2>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Fact label="Litres" value={units.litres.toFixed(1)} />
              <Fact label="Gallons" value={units.gallons.toFixed(1)} />
              <Fact label="Kegs" value={units.kegs.toFixed(2)} />
              <Fact label="Bathtubs" value={units.bathtubs.toFixed(3)} />
              <Fact label="In Big Macs" value={units.bigMacs.toFixed(0)} />
              <Fact label="Hours spent" value={units.hoursDrinking.toFixed(0)} />
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="stat-label mb-4">Group record</h2>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Fact label="Days active" value={String(stats.daysActive)} />
              <Fact
                label="Best day"
                value={stats.biggestDay ? String(stats.biggestDay.count) : '—'}
              />
              <Fact label="Longest streak" value={`${stats.longestStreak}d`} />
              <Fact label="Current streak" value={`${stats.currentStreak}d`} />
            </dl>
          </section>
        </>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="stat-label">{label}</dt>
      <dd className="numerals mt-0.5 text-xl font-bold">{value}</dd>
    </div>
  );
}
