'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { preparePhoto } from '@/lib/image';

type MemberLite = { id: string; name: string };

type Row = {
  key: string;
  file: File;
  preview: string;
  memberId: string;
  /** Typed name for someone not in the list yet. */
  newName: string;
  /** YYYY-MM-DD, pre-filled from EXIF or the file's own timestamp. */
  date: string;
  status: 'pending' | 'working' | 'done' | 'failed';
  error?: string;
};

function toDateInput(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/**
 * Bulk import of beers already drunk.
 *
 * Photos upload one at a time from the browser -- straight to storage, same as
 * a normal log -- so a batch of 50 never runs into a serverless timeout, and a
 * partial failure leaves only the failed rows behind to retry.
 */
export function BackfillGrid({ members }: { members: MemberLite[] }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Remembers the last person picked, so working through one friend's photos
  // in a batch does not mean re-selecting them 40 times.
  const lastMember = useRef<string>('');

  async function addFiles(files: FileList) {
    const added: Row[] = [];

    for (const file of Array.from(files)) {
      // Reading EXIF here (rather than at upload time) means the date field is
      // already filled in when you look at the grid.
      let date = toDateInput(new Date(file.lastModified || Date.now()));
      try {
        const { takenAt } = await preparePhoto(file);
        if (takenAt) date = toDateInput(takenAt);
      } catch {
        // Keep the lastModified fallback.
      }

      added.push({
        key: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        preview: URL.createObjectURL(file),
        memberId: lastMember.current,
        newName: '',
        date,
        status: 'pending',
      });
    }

    // Oldest first, so the grid reads in the order the beers happened.
    added.sort((a, b) => a.date.localeCompare(b.date));
    setRows((current) => [...current, ...added]);
  }

  function update(key: string, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function uploadOne(row: Row): Promise<boolean> {
    const prepared = await preparePhoto(row.file);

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
    if (!upload.ok) throw new Error('Photo upload failed.');

    // Noon local, so a date-only entry cannot slip either side of midnight
    // and land on the wrong drinking day.
    const drankAt = new Date(`${row.date}T12:00:00`).toISOString();

    const save = await fetch('/api/admin/backfill', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        memberId: row.memberId || undefined,
        memberName: row.memberId ? undefined : row.newName,
        photoPath: signed.path,
        drankAt,
      }),
    });
    const data = await save.json();
    if (!save.ok) throw new Error(data.error ?? 'Could not save.');

    return true;
  }

  async function run() {
    const ready = rows.filter((r) => r.status !== 'done' && (r.memberId || r.newName.trim()));

    if (ready.length === 0) {
      setSummary('Pick who drank each beer first.');
      return;
    }

    setRunning(true);
    setSummary(null);

    let succeeded = 0;
    let failed = 0;

    for (const row of ready) {
      update(row.key, { status: 'working', error: undefined });
      try {
        await uploadOne(row);
        update(row.key, { status: 'done' });
        succeeded += 1;
      } catch (caught) {
        update(row.key, {
          status: 'failed',
          error: caught instanceof Error ? caught.message : 'Failed.',
        });
        failed += 1;
      }
    }

    // Backfilled beers arrive in whatever order you entered them, so their
    // numbers only become correct once the whole batch is in.
    if (succeeded > 0) {
      try {
        await fetch('/api/admin/actions', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'renumber' }),
        });
      } catch {
        setSummary('Imported, but renumbering failed — hit "Renumber now" on the admin page.');
      }
    }

    setRunning(false);
    setSummary(
      `Imported ${succeeded}${failed > 0 ? `, ${failed} failed — fix and run again` : ''}. ` +
        (succeeded > 0 ? 'Numbers are now in date order.' : ''),
    );

    // Clear the finished rows so only retries remain.
    setRows((current) => current.filter((r) => r.status !== 'done'));
  }

  const ready = rows.filter((r) => r.memberId || r.newName.trim()).length;

  return (
    <div className="space-y-5 py-4">
      <div>
        <Link href="/admin" className="text-sm text-ash hover:text-foam">
          ← Admin
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold">Import old beers</h1>
        <p className="mt-1 text-ash">
          Save the photos out of the group chat, then drop them all in at once. Dates come from
          the photos where possible.
        </p>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) addFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <button className="btn-primary w-full py-4" onClick={() => fileInput.current?.click()}>
        Choose photos
      </button>

      {summary && (
        <p className="rounded-xl border border-amber/40 bg-amber/10 px-4 py-3 text-sm text-pour">
          {summary}
        </p>
      )}

      {rows.length > 0 && (
        <>
          <div className="flex items-center justify-between text-sm text-ash">
            <span>
              {rows.length} photo{rows.length === 1 ? '' : 's'} · {ready} ready
            </span>
            <button
              className="underline underline-offset-2 hover:text-foam"
              disabled={running}
              onClick={() => setRows([])}
            >
              clear all
            </button>
          </div>

          <ul className="space-y-2">
            {rows.map((row) => (
              <li
                key={row.key}
                className={`card flex items-center gap-3 p-3 ${
                  row.status === 'failed' ? 'border-amber/60' : ''
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={row.preview}
                  alt=""
                  className="h-14 w-14 shrink-0 rounded-lg bg-night object-cover"
                />

                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex gap-2">
                    <select
                      className="field flex-1 py-1.5 text-sm"
                      value={row.memberId}
                      disabled={running}
                      onChange={(e) => {
                        lastMember.current = e.target.value;
                        update(row.key, { memberId: e.target.value });
                      }}
                    >
                      <option value="">Someone new…</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>

                    <input
                      type="date"
                      className="field w-40 py-1.5 text-sm"
                      value={row.date}
                      disabled={running}
                      max={toDateInput(new Date())}
                      onChange={(e) => update(row.key, { date: e.target.value })}
                    />
                  </div>

                  {!row.memberId && (
                    <input
                      className="field py-1.5 text-sm"
                      placeholder="…or type a new name"
                      value={row.newName}
                      disabled={running}
                      onChange={(e) => update(row.key, { newName: e.target.value })}
                    />
                  )}

                  {row.error && <p className="text-xs text-amber">{row.error}</p>}
                </div>

                <div className="w-16 shrink-0 text-right text-xs">
                  {row.status === 'working' && <span className="text-pour">…</span>}
                  {row.status === 'done' && <span className="text-pour">✓</span>}
                  {row.status === 'failed' && <span className="text-amber">retry</span>}
                  {row.status === 'pending' && (
                    <button
                      className="text-ash underline underline-offset-2 hover:text-foam"
                      disabled={running}
                      onClick={() => setRows((c) => c.filter((r) => r.key !== row.key))}
                    >
                      remove
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <button
            className="btn-primary w-full py-4 text-lg"
            disabled={running || ready === 0}
            onClick={run}
          >
            {running ? 'Importing…' : `Import ${ready} beer${ready === 1 ? '' : 's'}`}
          </button>
        </>
      )}
    </div>
  );
}
