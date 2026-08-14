/**
 * Shown when the app cannot reach Supabase, which on a fresh clone means the
 * env vars or the schema are not in place yet. A blank error page here would
 * be a miserable first five minutes.
 */
export function SetupNotice({ message }: { message?: string }) {
  return (
    <div className="card mt-6 p-6">
      <p className="text-3xl">🔌</p>
      <h1 className="mt-2 font-display text-2xl font-bold">Almost there</h1>
      <p className="mt-2 text-ash">
        The site is running but cannot reach the database yet. Two things to check:
      </p>

      <ol className="mt-4 space-y-3 text-sm">
        <li className="flex gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber text-xs font-bold text-night">
            1
          </span>
          <span>
            Set <code className="rounded bg-night px-1.5 py-0.5 text-pour">NEXT_PUBLIC_SUPABASE_URL</code>{' '}
            and <code className="rounded bg-night px-1.5 py-0.5 text-pour">SUPABASE_SERVICE_ROLE_KEY</code>{' '}
            in <code className="rounded bg-night px-1.5 py-0.5 text-pour">.env.local</code>.
          </span>
        </li>
        <li className="flex gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber text-xs font-bold text-night">
            2
          </span>
          <span>
            Run <code className="rounded bg-night px-1.5 py-0.5 text-pour">supabase/schema.sql</code>{' '}
            in the Supabase SQL editor.
          </span>
        </li>
      </ol>

      <p className="mt-4 text-sm text-ash">
        Full steps are in the README.
      </p>

      {message && (
        <p className="mt-4 rounded-lg border border-oak bg-night/60 p-3 font-mono text-xs text-ash">
          {message}
        </p>
      )}
    </div>
  );
}
