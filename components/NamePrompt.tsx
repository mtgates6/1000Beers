'use client';

import { useState } from 'react';
import { useMe } from './useMe';

type MemberLite = { id: string; name: string; emoji: string | null };

/**
 * First-visit welcome card. The whole of "signing up".
 *
 * When the typed name already exists we ask whether it is the same person
 * rather than assuming. Silently merging would fold two friends' counts
 * together; silently splitting would fragment one person's across devices.
 * Neither is recoverable without an admin, so the one extra tap is worth it.
 */
export function NamePrompt({ members }: { members: MemberLite[] }) {
  const { me, ready, setMe } = useMe(members);
  const [name, setName] = useState('');
  const [conflict, setConflict] = useState<MemberLite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!ready || me) return null;

  async function submit(confirmExisting: boolean) {
    setBusy(true);
    setError(null);

    try {
      const response = await fetch('/api/me', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, confirmExisting }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error ?? 'Something went wrong.');
        return;
      }

      if (data.conflict) {
        setConflict(data.member);
        return;
      }

      setMe(data.member);
      // Server components rendered with the old member list need refreshing.
      window.location.reload();
    } catch {
      setError('Could not reach the server. Check your connection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-night/90 p-4 backdrop-blur-md sm:items-center">
      <div className="card w-full max-w-sm animate-rise p-6">
        <div className="mb-1 text-4xl">🍺</div>
        <h1 className="font-display text-2xl font-bold">1000 Beers</h1>

        {!conflict ? (
          <>
            <p className="mt-1 text-sm text-ash">
              What should we call you? This is just so your beers count toward your name.
            </p>

            <form
              className="mt-5 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim() && !busy) submit(false);
              }}
            >
              <input
                className="field"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={30}
                autoFocus
                autoComplete="given-name"
              />
              <button className="btn-primary w-full" disabled={!name.trim() || busy}>
                {busy ? 'One sec…' : "Let's go"}
              </button>
            </form>

            {members.length > 0 && (
              <div className="mt-5 border-t border-oak pt-4">
                <p className="stat-label mb-2">Already here</p>
                <div className="flex flex-wrap gap-2">
                  {members.map((member) => (
                    <button
                      key={member.id}
                      className="rounded-full border border-oak px-3 py-1.5 text-sm transition hover:border-amber/60 hover:text-pour"
                      onClick={() => {
                        setName(member.name);
                        setConflict(member);
                      }}
                    >
                      {member.emoji ?? '🍺'} {member.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="mt-1 text-sm text-ash">
              There is already a{' '}
              <span className="font-semibold text-foam">{conflict.name}</span> here. Is that you?
            </p>
            <div className="mt-5 space-y-2">
              <button
                className="btn-primary w-full"
                disabled={busy}
                onClick={() => submit(true)}
              >
                Yes, that&apos;s me
              </button>
              <button
                className="btn-ghost w-full"
                disabled={busy}
                onClick={() => {
                  // Nudge toward a distinguishing name rather than auto-appending
                  // a number, which would leave "Matt2" in the leaderboard forever.
                  setConflict(null);
                  setName('');
                  setError('Add a last initial or nickname so you two stay separate.');
                }}
              >
                No, I&apos;m someone else
              </button>
            </div>
          </>
        )}

        {error && <p className="mt-3 text-sm text-amber">{error}</p>}
      </div>
    </div>
  );
}
