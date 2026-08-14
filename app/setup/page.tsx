import { headers } from 'next/headers';
import { SetupGuide } from '@/components/SetupGuide';
import { SetupNotice } from '@/components/SetupNotice';
import { allMembers } from '@/lib/data';

export const dynamic = 'force-dynamic';

export default async function SetupPage() {
  let members;
  try {
    members = (await allMembers()).map((m) => ({ id: m.id, name: m.name, emoji: m.emoji }));
  } catch (error) {
    return <SetupNotice message={error instanceof Error ? error.message : undefined} />;
  }

  // Built from the request rather than an env var so the copied links work on
  // localhost, a preview deploy and the real domain without configuration.
  const headerList = await headers();
  const host = headerList.get('x-forwarded-host') ?? headerList.get('host') ?? 'localhost:3000';
  const proto = headerList.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? `${proto}://${host}`;

  return (
    <div className="py-4">
      <h1 className="mb-1 font-display text-3xl font-bold">Log from your phone</h1>
      <p className="mb-6 text-ash">
        One tap from the group chat, without opening the site. Takes about two minutes to set up.
      </p>
      <SetupGuide members={members} origin={origin} />
    </div>
  );
}
