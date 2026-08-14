import { QuickLog } from '@/components/QuickLog';
import { SetupNotice } from '@/components/SetupNotice';
import { memberByToken } from '@/lib/shortcut';

export const dynamic = 'force-dynamic';

// A personal link — keep it out of search results.
export const metadata = { robots: { index: false, follow: false } };

export default async function QuickLogPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  let member;
  try {
    member = await memberByToken(token);
  } catch (error) {
    return <SetupNotice message={error instanceof Error ? error.message : undefined} />;
  }

  if (!member) {
    return (
      <div className="card mt-10 p-8 text-center">
        <p className="text-3xl">🤔</p>
        <h1 className="mt-2 font-display text-2xl font-bold">That link doesn&apos;t work</h1>
        <p className="mt-2 text-ash">
          It may have been replaced. Open the site, then go to Setup to get a new one.
        </p>
      </div>
    );
  }

  return (
    <div className="py-8">
      <QuickLog token={token} name={member.name} emoji={member.emoji} />
    </div>
  );
}
