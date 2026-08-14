import type { Metadata, Viewport } from 'next';
import './globals.css';
import { SiteHeader } from '@/components/SiteHeader';
import { NamePrompt } from '@/components/NamePrompt';
import { allMembers } from '@/lib/data';
import { GOAL } from '@/lib/supabase';

/**
 * Absolute base for OG image URLs. Vercel injects VERCEL_URL per deployment;
 * NEXT_PUBLIC_SITE_URL overrides it with the real domain, which matters because
 * chat apps unfurl the canonical link, not the preview one.
 */
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: '1000 Beers',
  description: `One group chat. ${GOAL} beers. A photo for every single one.`,
  manifest: '/manifest.webmanifest',
  openGraph: {
    title: '1000 Beers',
    description: `One group chat. ${GOAL} beers. A photo for every single one.`,
    type: 'website',
  },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  themeColor: '#0b0906',
  // The log form is used one-handed in dim bars; let people zoom.
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Loaded once here so the name prompt can offer existing members instead of
  // making everyone type their name from scratch on a new device.
  let members: { id: string; name: string; emoji: string | null }[] = [];
  try {
    members = (await allMembers()).map((m) => ({ id: m.id, name: m.name, emoji: m.emoji }));
  } catch {
    // Supabase not configured yet — the setup notice on the home page covers it.
  }

  return (
    <html lang="en">
      <body className="min-h-dvh">
        <SiteHeader />
        <main className="mx-auto w-full max-w-3xl px-4 pb-28 pt-4">{children}</main>
        <NamePrompt members={members} />
      </body>
    </html>
  );
}
