'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/', label: 'Progress' },
  { href: '/wall', label: 'Wall' },
  { href: '/leaderboard', label: 'Standings' },
  { href: '/setup', label: 'Phone' },
];

export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 border-b border-oak/60 bg-night/85 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-display font-bold">
          <span className="text-xl">🍺</span>
          <span className="tracking-tight">1000 Beers</span>
        </Link>

        <nav className="flex items-center gap-1">
          {TABS.map((tab) => {
            const active = pathname === tab.href;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
                  active ? 'bg-amber text-night' : 'text-ash hover:text-foam'
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
