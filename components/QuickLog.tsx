'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MilestoneConfetti } from './MilestoneConfetti';

/**
 * One-tap logging page for a personal link.
 *
 * A button rather than logging on page load: browsers preload and prefetch
 * links, and iOS restores tabs on wake, so anything that fired automatically
 * would invent beers nobody drank.
 */
export function QuickLog({ token, name, emoji }: { token: string; name: string; emoji: string | null }) {
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [number, setNumber] = useState<number | null>(null);
  const [milestone, setMilestone] = useState(false);

  async function log() {
    setState('sending');
    try {
      const response = await fetch(`/api/shortcut?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { accept: 'application/json' },
      });
      const data = await response.json();

      if (!response.ok) {
        setMessage(data.message ?? 'Could not log that.');
        setState('error');
        return;
      }

      setNumber(data.number ?? null);
      setMessage(data.message ?? '');
      setMilestone(
        typeof data.number === 'number' &&
          [1, 100, 250, 500, 750, data.goal].includes(data.number),
      );
      setState('done');
    } catch {
      setMessage('No connection. Try again in a moment.');
      setState('error');
    }
  }

  if (state === 'done') {
    return (
      <div className="card animate-rise p-8 text-center">
        {milestone && <MilestoneConfetti />}
        <p className="stat-label">{milestone ? 'Milestone beer' : 'Logged'}</p>
        <p className="numerals mt-2 font-display text-7xl font-black text-amber">#{number}</p>
        <p className="mt-2 text-ash">{message}</p>
        <p className="mt-4 text-sm text-ash">Type that number in the chat.</p>

        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            className="btn-ghost"
            onClick={() => {
              setState('idle');
              setNumber(null);
            }}
          >
            Log another
          </button>
          <Link href="/" className="btn-primary">
            See the progress
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="card p-8 text-center">
      <p className="stat-label">Logging as</p>
      <p className="mt-1 text-xl font-semibold">
        {emoji ?? '🍺'} {name}
      </p>

      <button
        className="btn-primary mt-8 w-full py-6 text-2xl"
        disabled={state === 'sending'}
        onClick={log}
      >
        {state === 'sending' ? 'Counting it…' : '🍺 Log a beer'}
      </button>

      {state === 'error' && <p className="mt-4 text-sm text-amber">{message}</p>}

      <p className="mt-6 text-xs text-ash">
        Add this page to your home screen for one-tap logging.
      </p>
    </div>
  );
}
