import { LogForm } from '@/components/LogForm';
import { SetupNotice } from '@/components/SetupNotice';
import { allMembers } from '@/lib/data';

export const dynamic = 'force-dynamic';

export default async function LogPage() {
  let members;
  try {
    members = (await allMembers()).map((m) => ({ id: m.id, name: m.name, emoji: m.emoji }));
  } catch (error) {
    return <SetupNotice message={error instanceof Error ? error.message : undefined} />;
  }

  return (
    <div className="py-4">
      <h1 className="mb-1 font-display text-3xl font-bold">Log a beer</h1>
      <p className="mb-6 text-ash">Photo, name, done.</p>
      <LogForm members={members} />
    </div>
  );
}
