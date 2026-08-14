'use client';

import { useState } from 'react';

/** Passcode form. The real check happens server-side in /api/admin. */
export function AdminGate() {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });

      if (!response.ok) {
        const data = await response.json();
        setError(data.error ?? 'Wrong passcode.');
        return;
      }

      window.location.reload();
    } catch {
      setError('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card mx-auto mt-16 max-w-sm p-6">
      <h1 className="font-display text-2xl font-bold">Admin</h1>
      <p className="mt-1 text-sm text-ash">For fixing mistakes and importing history.</p>

      <input
        className="field mt-5"
        type="password"
        placeholder="Passcode"
        value={passcode}
        onChange={(e) => setPasscode(e.target.value)}
        autoFocus
      />

      <button className="btn-primary mt-3 w-full" disabled={!passcode || busy}>
        {busy ? 'Checking…' : 'Unlock'}
      </button>

      {error && <p className="mt-3 text-sm text-amber">{error}</p>}
    </form>
  );
}
