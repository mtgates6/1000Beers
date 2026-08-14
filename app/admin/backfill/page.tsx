import { isAdmin } from '@/lib/admin-auth';
import { AdminGate } from '@/components/AdminGate';
import { BackfillGrid } from '@/components/BackfillGrid';
import { SetupNotice } from '@/components/SetupNotice';
import { allMembers } from '@/lib/data';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };

export default async function BackfillPage() {
  if (!(await isAdmin())) {
    return <AdminGate />;
  }

  try {
    const members = (await allMembers()).map((m) => ({ id: m.id, name: m.name }));
    return <BackfillGrid members={members} />;
  } catch (error) {
    return <SetupNotice message={error instanceof Error ? error.message : undefined} />;
  }
}
