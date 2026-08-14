'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { preparePhoto } from '@/lib/image';
import { useMe } from './useMe';
import { MilestoneConfetti } from './MilestoneConfetti';

type MemberLite = { id: string; name: string; emoji: string | null };
type Stage = 'idle' | 'preparing' | 'uploading' | 'saving' | 'done';

/**
 * The logging flow: pick a photo, confirm who you are, submit.
 *
 * The photo goes straight from the browser to Supabase Storage using a signed
 * URL, then a second call records the beer and returns its number. Keeping the
 * bytes out of our serverless function avoids Vercel's 4.5MB body cap, which a
 * phone photo can exceed whenever the client-side resize is skipped.
 */
export function LogForm({ members }: { members: MemberLite[] }) {
  const { me, ready } = useMe(members);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [stage, setStage] = useState<Stage>('idle');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ number: number; isMilestone: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // One key per attempt. A double-tapped submit reuses it, so the server
  // returns the first beer instead of logging a second one.
  const idempotencyKey = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const busy = stage !== 'idle' && stage !== 'done';

  async function submit() {
    if (!file || !me) return;

    setError(null);

    try {
      setStage('preparing');
      const prepared = await preparePhoto(file);

      setStage('uploading');
      const signRequest = await fetch('/api/beers', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ extension: prepared.extension }),
      });
      const signed = await signRequest.json();
      if (!signRequest.ok) throw new Error(signed.error ?? 'Could not start the upload.');

      const upload = await fetch(signed.signedUrl, {
        method: 'PUT',
        headers: { 'content-type': prepared.blob.type || 'application/octet-stream' },
        body: prepared.blob,
      });
      if (!upload.ok) throw new Error('The photo did not upload. Try again.');

      setStage('saving');
      const confirm = await fetch('/api/beers/confirm', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          memberId: me.id,
          photoPath: signed.path,
          caption,
          // EXIF timestamp when the photo has one, so a picture taken an hour
          // ago lands at the right point in the log.
          drankAt: prepared.takenAt?.toISOString(),
          idempotencyKey: idempotencyKey.current,
        }),
      });
      const data = await confirm.json();
      if (!confirm.ok) throw new Error(data.error ?? 'Could not log that beer.');

      setResult({ number: data.number, isMilestone: data.isMilestone });
      setStage('done');
    } catch (caught) {
      // The chosen file stays in state so retrying does not mean re-staging a
      // beer you already drank.
      setError(caught instanceof Error ? caught.message : 'Something went wrong.');
      setStage('idle');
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

  if (stage === 'done' && result) {
    return (
      <div className="card animate-rise p-8 text-center">
        {result.isMilestone && <MilestoneConfetti />}
        <p className="stat-label">
          {result.isMilestone ? 'Milestone beer' : 'Logged'}
        </p>
        <p className="numerals mt-2 font-display text-7xl font-black text-amber">
          #{result.number}
        </p>
        <p className="mt-2 text-ash">
          {result.isMilestone
            ? 'Absolute scenes. Tell the group chat.'
            : `Nice one, ${me.name}.`}
        </p>

        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            className="btn-ghost"
            onClick={() => {
              setFile(null);
              setCaption('');
              setResult(null);
              setStage('idle');
              idempotencyKey.current = crypto.randomUUID();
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
    <div className="space-y-4">
      <div className="card overflow-hidden">
        <button
          type="button"
          className="relative flex aspect-[4/3] w-full items-center justify-center bg-night/50 transition hover:bg-night/30"
          onClick={() => fileInput.current?.click()}
          disabled={busy}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Your beer" className="h-full w-full object-cover" />
          ) : (
            <span className="flex flex-col items-center gap-2 text-ash">
              <span className="text-5xl">📸</span>
              <span className="font-medium">Tap to photograph your beer</span>
              <span className="text-xs">Every beer needs a picture. Rules are rules.</span>
            </span>
          )}
        </button>

        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          // Opens the rear camera directly on a phone rather than the gallery.
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (chosen) {
              setFile(chosen);
              setError(null);
            }
          }}
        />

        {preview && (
          <button
            type="button"
            className="w-full border-t border-oak py-2.5 text-sm text-ash transition hover:text-foam"
            onClick={() => fileInput.current?.click()}
            disabled={busy}
          >
            Retake
          </button>
        )}
      </div>

      <input
        className="field"
        placeholder="Caption (optional)"
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        maxLength={280}
        disabled={busy}
      />

      <div className="card flex items-center justify-between p-4">
        <div>
          <p className="stat-label">Drinking as</p>
          <p className="font-semibold">
            {me.emoji ?? '🍺'} {me.name}
          </p>
        </div>
        <button
          className="text-sm text-ash underline underline-offset-4 transition hover:text-foam"
          onClick={() => {
            document.cookie = 'beers_me=; path=/; max-age=0';
            window.location.reload();
          }}
        >
          Not you?
        </button>
      </div>

      {error && (
        <p className="rounded-xl border border-amber/40 bg-amber/10 px-4 py-3 text-sm text-pour">
          {error}
        </p>
      )}

      <button className="btn-primary w-full py-4 text-lg" disabled={!file || busy} onClick={submit}>
        {stage === 'preparing' && 'Shrinking the photo…'}
        {stage === 'uploading' && 'Uploading…'}
        {stage === 'saving' && 'Counting it…'}
        {stage === 'idle' && (file ? 'Log this beer' : 'Add a photo first')}
      </button>
    </div>
  );
}
