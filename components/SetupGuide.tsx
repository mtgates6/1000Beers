'use client';

import { useEffect, useState } from 'react';
import { useMe } from './useMe';

type MemberLite = { id: string; name: string; emoji: string | null };
type Loaded = { id: string; name: string; emoji: string | null; shortcut_token: string };

/**
 * Per-person setup for logging from the phone.
 *
 * Written for someone who has never opened the Shortcuts app: four steps, three
 * actions, and the URL is copied rather than typed because nobody is retyping a
 * UUID on a phone keyboard.
 */
export function SetupGuide({ members, origin }: { members: MemberLite[]; origin: string }) {
  const { me, ready } = useMe(members);
  const [member, setMember] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready || !me) return;
    fetch('/api/shortcut/token')
      .then((r) => r.json())
      .then((d) => (d.member ? setMember(d.member) : setError(d.error ?? 'Could not load.')))
      .catch(() => setError('Could not reach the server.'));
  }, [ready, me]);

  async function regenerate() {
    if (
      !window.confirm(
        'Make a new link?\n\nYour old one stops working immediately, and you will need to ' +
          'update the Shortcut on your phone.',
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/shortcut/token', { method: 'POST' });
      const data = await response.json();
      if (data.member) setMember(data.member);
      else setError(data.error ?? 'Could not make a new link.');
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setError('Could not copy — select the text and copy it by hand.');
    }
  }

  if (!ready) return null;

  if (!me) {
    return (
      <p className="card p-6 text-center text-ash">
        Tell us your name first — the prompt should be right there.
      </p>
    );
  }

  if (error && !member) {
    return <p className="card p-6 text-center text-amber">{error}</p>;
  }

  if (!member) {
    return <p className="card p-6 text-center text-ash">Loading your link…</p>;
  }

  const postUrl = `${origin}/api/shortcut?token=${member.shortcut_token}`;
  const tapUrl = `${origin}/q/${member.shortcut_token}`;

  return (
    <div className="space-y-6">
      <div className="card p-5">
        <p className="stat-label">Setting up for</p>
        <p className="mt-1 text-lg font-semibold">
          {member.emoji ?? '🍺'} {member.name}
        </p>
        <p className="mt-2 text-sm text-ash">
          These links are personal — they log beers as you. Don&apos;t post them in the group
          chat, or everyone&apos;s beers will land on your name.
        </p>
      </div>

      <section className="card p-5">
        <h2 className="font-display text-xl font-bold">Option 1 · One tap from Messages</h2>
        <p className="mt-1 text-sm text-ash">
          Best option on iPhone. Lets you log without leaving the group chat.
        </p>

        <ol className="mt-5 space-y-4">
          <Step n={1}>
            Copy your personal link.
            <button
              className="btn-ghost mt-2 w-full px-4 py-2.5 text-sm"
              onClick={() => copy(postUrl, 'post')}
            >
              {copied === 'post' ? '✓ Copied' : 'Copy my link'}
            </button>
          </Step>

          <Step n={2}>
            Open the <b>Shortcuts</b> app → <b>+</b> → <b>Add Action</b>. Search for{' '}
            <b>Get Contents of URL</b> and add it. Paste your link into the URL box, then tap the
            arrow to expand it and set <b>Method</b> to <b>POST</b>.
          </Step>

          <Step n={3}>
            Add a second action: search <b>Show Notification</b>, add it, and set its text to the{' '}
            <b>Contents of URL</b> variable. That&apos;s what shows you the beer number.
          </Step>

          <Step n={4}>
            Tap the shortcut name → <b>Rename</b> it &ldquo;Log Beer&rdquo;, then turn on{' '}
            <b>Show in Share Sheet</b>. Done.
          </Step>
        </ol>

        <div className="mt-5 rounded-xl border border-oak bg-night/50 p-4 text-sm">
          <p className="font-semibold">Then, for every beer:</p>
          <p className="mt-1 text-ash">
            Post your photo in the chat as normal → long-press it → <b>Share</b> →{' '}
            <b>Log Beer</b>. A notification comes back with the official number, which is the one
            to type in the chat.
          </p>
          <p className="mt-2 text-ash">
            It also runs from the Home Screen, the Action Button, or a Back Tap.
          </p>
        </div>

        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-ash hover:text-foam">
            Want your photos on the wall too?
          </summary>
          <p className="mt-2 text-sm text-ash">
            By default the Shortcut logs the beer without the picture. To include it, add a{' '}
            <b>Get Images from Input</b> action at the top, and in{' '}
            <b>Get Contents of URL</b> set Request Body to <b>Form</b> with one field named{' '}
            <code className="rounded bg-night px-1 text-pour">photo</code> set to that image.
            Your beers then show up as photos instead of plain tiles.
          </p>
        </details>
      </section>

      <section className="card p-5">
        <h2 className="font-display text-xl font-bold">Option 2 · A button on your home screen</h2>
        <p className="mt-1 text-sm text-ash">
          Works on Android and anything else. No Shortcuts app needed.
        </p>

        <ol className="mt-4 space-y-3">
          <Step n={1}>
            Open your quick-log page.
            <button
              className="btn-ghost mt-2 w-full px-4 py-2.5 text-sm"
              onClick={() => copy(tapUrl, 'tap')}
            >
              {copied === 'tap' ? '✓ Copied' : 'Copy the link'}
            </button>
            <a
              href={tapUrl}
              className="btn-primary mt-2 w-full px-4 py-2.5 text-sm"
              target="_blank"
              rel="noreferrer"
            >
              Open it now
            </a>
          </Step>
          <Step n={2}>
            In your browser menu, choose <b>Add to Home Screen</b>. Tap that icon, then the big
            button, and the beer is logged.
          </Step>
        </ol>
      </section>

      <section className="card p-5">
        <h2 className="stat-label">If a link leaks</h2>
        <p className="mt-2 text-sm text-ash">
          Anyone holding it can log beers as you. Making a new one kills the old link
          immediately — you&apos;ll need to paste the new one into your Shortcut.
        </p>
        <button className="btn-ghost mt-3 text-sm" disabled={busy} onClick={regenerate}>
          {busy ? 'Working…' : 'Give me a new link'}
        </button>
      </section>

      {error && <p className="text-sm text-amber">{error}</p>}
    </div>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber text-xs font-bold text-night">
        {n}
      </span>
      <div className="min-w-0 flex-1 text-sm leading-relaxed">{children}</div>
    </li>
  );
}
