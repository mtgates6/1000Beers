'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { photoUrl, type BeerWithMember } from '@/lib/shared';

type MemberRow = { id: string; name: string; emoji: string | null; count: number };

export function AdminConsole({
  members,
  recent,
  deleted,
}: {
  members: MemberRow[];
  recent: BeerWithMember[];
  deleted: BeerWithMember[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [mergeFrom, setMergeFrom] = useState('');
  const [mergeInto, setMergeInto] = useState('');

  const working = busy || pending;

  async function call(body: Record<string, string>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;

    setBusy(true);
    setMessage(null);

    try {
      const response = await fetch('/api/admin/actions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json();

      if (!response.ok) {
        setMessage(data.error ?? 'That did not work.');
        return;
      }

      setMessage('Done.');
      startTransition(() => router.refresh());
    } catch {
      setMessage('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteBeer(beer: BeerWithMember) {
    if (
      !window.confirm(
        `Delete beer #${beer.beer_number} (${beer.member.name})?\n\n` +
          'Everything above it shifts down by one. You can restore it below.',
      )
    ) {
      return;
    }

    setBusy(true);
    setMessage(null);

    try {
      const response = await fetch(`/api/admin/beers/${beer.id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.error ?? 'Could not delete.');
        return;
      }
      setMessage(`Deleted #${beer.beer_number}.`);
      startTransition(() => router.refresh());
    } finally {
      setBusy(false);
    }
  }

  async function logOut() {
    await fetch('/api/admin', { method: 'DELETE' });
    window.location.href = '/';
  }

  return (
    <div className="space-y-6 py-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-3xl font-bold">Admin</h1>
        <button className="text-sm text-ash underline underline-offset-4" onClick={logOut}>
          Lock
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link href="/admin/backfill" className="btn-primary">
          Import old beers
        </Link>
        <button
          className="btn-ghost"
          disabled={working}
          onClick={() =>
            call(
              { action: 'renumber' },
              'Renumber every beer by the date it was drunk?\n\nUse this after editing dates or importing history.',
            )
          }
        >
          Renumber now
        </button>
      </div>

      {message && (
        <p className="rounded-xl border border-amber/40 bg-amber/10 px-4 py-3 text-sm text-pour">
          {message}
        </p>
      )}

      <section className="card p-5">
        <h2 className="stat-label mb-4">People</h2>
        <ul className="space-y-2">
          {members.map((member) => (
            <li key={member.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm">
                {member.emoji ?? '🍺'} {member.name}
                <span className="text-ash"> · {member.count}</span>
              </span>

              <button
                className="text-xs text-ash underline underline-offset-2 hover:text-foam"
                disabled={working}
                onClick={() => {
                  const name = window.prompt('New name', member.name);
                  if (name && name !== member.name) {
                    call({ action: 'rename', memberId: member.id, name });
                  }
                }}
              >
                rename
              </button>

              <button
                className="text-xs text-ash underline underline-offset-2 hover:text-foam"
                disabled={working}
                onClick={() => {
                  const emoji = window.prompt('Emoji for this person', member.emoji ?? '');
                  if (emoji !== null) {
                    call({ action: 'setEmoji', memberId: member.id, emoji });
                  }
                }}
              >
                emoji
              </button>
            </li>
          ))}
          {members.length === 0 && <li className="text-sm text-ash">Nobody yet.</li>}
        </ul>

        {members.length > 1 && (
          <div className="mt-5 border-t border-oak pt-4">
            <p className="stat-label mb-2">Merge duplicates</p>
            <p className="mb-3 text-xs text-ash">
              Moves every beer from the first person to the second, then deletes the first.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="field flex-1 py-2 text-sm"
                value={mergeFrom}
                onChange={(e) => setMergeFrom(e.target.value)}
              >
                <option value="">Move beers from…</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.count})
                  </option>
                ))}
              </select>

              <span className="text-ash">→</span>

              <select
                className="field flex-1 py-2 text-sm"
                value={mergeInto}
                onChange={(e) => setMergeInto(e.target.value)}
              >
                <option value="">…into</option>
                {members
                  .filter((m) => m.id !== mergeFrom)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.count})
                    </option>
                  ))}
              </select>

              <button
                className="btn-ghost px-4 py-2 text-sm"
                disabled={!mergeFrom || !mergeInto || working}
                onClick={() => {
                  const from = members.find((m) => m.id === mergeFrom);
                  const into = members.find((m) => m.id === mergeInto);
                  call(
                    { action: 'merge', fromId: mergeFrom, intoId: mergeInto },
                    `Move all ${from?.count} of ${from?.name}'s beers to ${into?.name} and delete ${from?.name}?`,
                  ).then(() => {
                    setMergeFrom('');
                    setMergeInto('');
                  });
                }}
              >
                Merge
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="card p-5">
        <h2 className="stat-label mb-4">Recent beers</h2>
        <ul className="divide-y divide-oak/60">
          {recent.map((beer) => (
            <li key={beer.id} className="flex items-center gap-3 py-2.5">
              {beer.photo_path ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoUrl(beer.photo_path)}
                  alt=""
                  loading="lazy"
                  className="h-11 w-11 shrink-0 rounded-lg bg-night object-cover"
                />
              ) : (
                <span
                  title="Logged from a phone, no photo"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-oak/60 text-lg opacity-50"
                >
                  🍺
                </span>
              )}

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">
                  <span className="numerals font-bold text-amber">#{beer.beer_number}</span>{' '}
                  {beer.member.name}
                </p>
                <p className="truncate text-xs text-ash">
                  {new Date(beer.drank_at).toLocaleString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>

              <button
                className="shrink-0 text-xs text-ash underline underline-offset-2 hover:text-foam"
                disabled={working}
                onClick={() => {
                  const current = new Date(beer.drank_at);
                  // datetime-local wants local time without a zone suffix.
                  const local = new Date(current.getTime() - current.getTimezoneOffset() * 60000)
                    .toISOString()
                    .slice(0, 16);
                  const next = window.prompt('When was it drunk? (YYYY-MM-DDTHH:MM)', local);
                  if (!next) return;

                  setBusy(true);
                  fetch(`/api/admin/beers/${beer.id}`, {
                    method: 'PATCH',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ drankAt: new Date(next).toISOString() }),
                  })
                    .then(async (r) => {
                      const data = await r.json();
                      setMessage(r.ok ? 'Date changed and beers renumbered.' : data.error);
                      if (r.ok) startTransition(() => router.refresh());
                    })
                    .finally(() => setBusy(false));
                }}
              >
                date
              </button>

              <button
                className="shrink-0 text-xs text-amber underline underline-offset-2"
                disabled={working}
                onClick={() => deleteBeer(beer)}
              >
                delete
              </button>
            </li>
          ))}
          {recent.length === 0 && <li className="py-2 text-sm text-ash">Nothing logged yet.</li>}
        </ul>
      </section>

      {deleted.length > 0 && (
        <section className="card p-5">
          <h2 className="stat-label mb-1">Deleted</h2>
          <p className="mb-4 text-xs text-ash">
            Nothing is ever really gone — restoring puts a beer back in date order.
          </p>
          <ul className="divide-y divide-oak/60">
            {deleted.map((beer) => (
              <li key={beer.id} className="flex items-center gap-3 py-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={beer.photo_path ? photoUrl(beer.photo_path) : undefined}
                  alt=""
                  loading="lazy"
                  className="h-9 w-9 shrink-0 rounded-lg bg-oak/60 object-cover opacity-50"
                />
                <span className="min-w-0 flex-1 truncate text-sm text-ash">
                  {beer.member.name} ·{' '}
                  {new Date(beer.drank_at).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
                <button
                  className="shrink-0 text-xs text-pour underline underline-offset-2"
                  disabled={working}
                  onClick={() => call({ action: 'restore', beerId: beer.id })}
                >
                  restore
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
