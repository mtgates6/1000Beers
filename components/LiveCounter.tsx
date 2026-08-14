'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BeerGlass } from './BeerGlass';

/**
 * The big number, kept fresh by polling.
 *
 * Polling a count query every 30s is enough for a group chat and avoids the
 * realtime-subscription machinery, which would need an anon key and RLS read
 * policies -- a meaningfully larger surface for a counter that changes a few
 * times a night.
 */
export function LiveCounter({ initialTotal, goal }: { initialTotal: number; goal: number }) {
  const [total, setTotal] = useState(initialTotal);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      // Don't poll a tab nobody is looking at.
      if (document.visibilityState !== 'visible') return;

      try {
        const response = await fetch('/api/total', { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        if (cancelled || typeof data.total !== 'number') return;

        setTotal((current) => {
          // Someone else logged a beer: refresh the server-rendered sections
          // (recent strip, milestones) so they do not go stale behind the count.
          if (data.total !== current) router.refresh();
          return data.total;
        });
      } catch {
        // Offline or a blip. The next tick tries again.
      }
    }

    const interval = window.setInterval(poll, 30_000);
    document.addEventListener('visibilitychange', poll);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [router]);

  const percent = goal > 0 ? Math.min(100, (total / goal) * 100) : 0;
  const complete = total >= goal;

  return (
    <div className="flex items-center gap-6">
      <BeerGlass percent={percent} className="h-52 w-auto shrink-0 sm:h-64" />

      <div className="min-w-0">
        <p className="stat-label">{complete ? 'Finished' : 'Beers so far'}</p>
        <p className="numerals font-display text-6xl font-black leading-none text-foam sm:text-7xl">
          {total.toLocaleString()}
        </p>
        <p className="numerals mt-1 text-2xl font-bold text-ash">
          / {goal.toLocaleString()}
        </p>

        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-oak">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber to-pour transition-[width] duration-1000 ease-out"
            style={{ width: `${percent}%` }}
          />
        </div>

        <p className="mt-2 text-sm text-ash">
          {complete ? (
            <span className="font-semibold text-pour">All of them. Every single one. 🏁</span>
          ) : (
            <>
              <span className="font-semibold text-foam">{(goal - total).toLocaleString()}</span> to go
              <span className="text-ash/60"> · {percent.toFixed(1)}%</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
