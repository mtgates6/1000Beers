import { isAdmin } from '@/lib/admin-auth';
import { AdminGate } from '@/components/AdminGate';
import { AdminConsole } from '@/components/AdminConsole';
import { SetupNotice } from '@/components/SetupNotice';
import { allBeers, allMembers, deletedBeers, recentBeers } from '@/lib/data';
import { standings } from '@/lib/stats';

export const dynamic = 'force-dynamic';

// Unlisted, and kept out of search results for good measure.
export const metadata = { robots: { index: false, follow: false } };

export default async function AdminPage() {
  if (!(await isAdmin())) {
    return <AdminGate />;
  }

  try {
    const [members, recent, deleted, beers] = await Promise.all([
      allMembers(),
      recentBeers(40),
      deletedBeers(30),
      allBeers(),
    ]);

    const counts = new Map(standings(beers).map((s) => [s.id, s.count]));

    return (
      <AdminConsole
        members={members.map((m) => ({
          id: m.id,
          name: m.name,
          emoji: m.emoji,
          count: counts.get(m.id) ?? 0,
        }))}
        recent={recent}
        deleted={deleted}
      />
    );
  } catch (error) {
    return <SetupNotice message={error instanceof Error ? error.message : undefined} />;
  }
}
