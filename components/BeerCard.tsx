import { photoUrl, type BeerWithMember } from '@/lib/shared';

/** Human-friendly relative time: "2h ago", "yesterday", "12 Mar". */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const diff = now.getTime() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60_000);

  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.round(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days}d ago`;

  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function BeerCard({
  beer,
  priority = false,
}: {
  beer: BeerWithMember;
  priority?: boolean;
}) {
  return (
    <figure className="group relative overflow-hidden rounded-xl border border-oak bg-stout">
      {beer.photo_path ? (
        <>
          {/* Plain <img>: photos are already downscaled to ~1600px on upload, so
              Next/Image's optimizer would add cost and config for no real gain. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photoUrl(beer.photo_path)}
            alt={beer.caption ?? `Beer number ${beer.beer_number}`}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            className="aspect-square w-full bg-night object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        </>
      ) : (
        // Beers logged from a phone Shortcut carry no picture. Giving them a
        // designed tile keeps the wall looking deliberate rather than broken.
        <div
          aria-label={`Beer number ${beer.beer_number}, no photo`}
          className="flex aspect-square w-full flex-col items-center justify-center bg-gradient-to-br from-oak via-stout to-night"
        >
          <span className="numerals font-display text-4xl font-black text-amber/80 sm:text-5xl">
            {beer.beer_number}
          </span>
          <span className="mt-1 text-2xl opacity-30">🍺</span>
        </div>
      )}

      {/* Photo-less tiles already show the number at full size. */}
      {beer.photo_path && (
        <span className="numerals absolute left-2 top-2 rounded-full bg-night/85 px-2.5 py-1 text-xs font-bold text-amber backdrop-blur-sm">
          #{beer.beer_number}
        </span>
      )}

      <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-night via-night/85 to-transparent p-2.5 pt-8">
        <p className="truncate text-sm font-semibold">
          {beer.member.emoji ?? '🍺'} {beer.member.name}
        </p>
        {beer.caption ? (
          <p className="truncate text-xs text-ash">{beer.caption}</p>
        ) : (
          <p className="text-xs text-ash">{timeAgo(beer.drank_at)}</p>
        )}
      </figcaption>
    </figure>
  );
}
