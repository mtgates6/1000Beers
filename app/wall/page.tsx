import Link from 'next/link';
import { BeerCard } from '@/components/BeerCard';
import { SetupNotice } from '@/components/SetupNotice';
import { beerCount, recentBeers } from '@/lib/data';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 60;

export default async function WallPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);

  let beers;
  let total;
  try {
    [beers, total] = await Promise.all([
      recentBeers(PAGE_SIZE, (page - 1) * PAGE_SIZE),
      beerCount(),
    ]);
  } catch (error) {
    return <SetupNotice message={error instanceof Error ? error.message : undefined} />;
  }

  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="py-4">
      <div className="mb-5 flex items-baseline justify-between">
        <h1 className="font-display text-3xl font-bold">The wall</h1>
        <p className="text-sm text-ash">{total.toLocaleString()} beers</p>
      </div>

      {beers.length === 0 ? (
        <p className="card p-8 text-center text-ash">
          {page > 1 ? 'Nothing on this page.' : 'No beers yet. Be the one to start it.'}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
          {beers.map((beer, i) => (
            <BeerCard key={beer.id} beer={beer} priority={i < 6} />
          ))}
        </div>
      )}

      {lastPage > 1 && (
        <nav className="mt-8 flex items-center justify-between">
          {page > 1 ? (
            <Link href={`/wall?page=${page - 1}`} className="btn-ghost">
              ← Newer
            </Link>
          ) : (
            <span />
          )}

          <span className="numerals text-sm text-ash">
            {page} / {lastPage}
          </span>

          {page < lastPage ? (
            <Link href={`/wall?page=${page + 1}`} className="btn-ghost">
              Older →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
