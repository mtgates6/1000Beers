#!/usr/bin/env node
/**
 * Setup check:  npm run doctor
 *
 * Confirms .env.local is filled in correctly and that the app can actually
 * reach the database, the functions and the photo bucket. Catches the setup
 * mistakes that otherwise surface as a blank page or a failed upload later:
 * pasting the anon key instead of the service role key, pointing at the wrong
 * project, or running the schema in a different one from the app.
 */

import { createClient } from '@supabase/supabase-js';

const results = [];
let failed = false;

const ok = (m, d) => results.push(['ok', m, d]);
const warn = (m, d) => results.push(['warn', m, d]);
const bad = (m, d) => {
  failed = true;
  results.push(['bad', m, d]);
};

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const schema = process.env.SUPABASE_SCHEMA ?? 'public';

// --- Environment -----------------------------------------------------------

if (!url) {
  bad('NEXT_PUBLIC_SUPABASE_URL is not set', 'Supabase → Settings → API → Project URL');
} else if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url.trim())) {
  warn('NEXT_PUBLIC_SUPABASE_URL looks unusual', `got: ${url}`);
} else {
  ok('Project URL', url.replace(/^https:\/\/([a-z0-9]{6})[a-z0-9]*/, 'https://$1…'));
}

/** Reads a JWT payload without verifying it — we only want the role claim. */
function jwtPayload(token) {
  try {
    const [, body] = token.split('.');
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

if (!key) {
  bad('SUPABASE_SERVICE_ROLE_KEY is not set', 'Supabase → Settings → API → service_role');
} else {
  const payload = jwtPayload(key.trim());
  if (!payload) {
    bad('SUPABASE_SERVICE_ROLE_KEY is not a valid key', 'Re-copy it from the dashboard.');
  } else if (payload.role === 'anon') {
    // The single most common setup mistake. The anon key cannot see past RLS,
    // so every page would render empty with no obvious error.
    bad(
      'That is the ANON key, not the service role key',
      'They sit next to each other in the dashboard. This app needs service_role.',
    );
  } else if (payload.role !== 'service_role') {
    bad(`Key has role "${payload.role}"`, 'Expected service_role.');
  } else {
    ok('Service role key', 'role claim is service_role');
    if (url && payload.ref && !url.includes(payload.ref)) {
      bad(
        'Key belongs to a DIFFERENT project than the URL',
        `key ref: ${payload.ref} — the schema is probably installed in the other one.`,
      );
    }
  }
}

const secret = process.env.ADMIN_SESSION_SECRET ?? '';
if (secret.length < 32) {
  bad(
    'ADMIN_SESSION_SECRET is missing or too short',
    'Needs 32+ chars. Generate one: openssl rand -base64 32',
  );
} else {
  ok('Admin session secret', `${secret.length} characters`);
}

if (!process.env.ADMIN_PASSCODE) {
  warn('ADMIN_PASSCODE is not set', '/admin will be unreachable until it is.');
} else {
  ok('Admin passcode', 'set');
}

if (schema !== 'public') {
  warn(
    `Using schema "${schema}"`,
    'Only correct if you ran schema-shared-project.sql AND added it to Exposed schemas.',
  );
}

// --- Live checks -----------------------------------------------------------

if (!failed && url && key) {
  const db = createClient(url.trim().replace(/\/$/, ''), key.trim(), {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema },
  });

  const { count, error: readError } = await db
    .from('beers')
    .select('id', { count: 'exact', head: true });

  if (readError) {
    if (/fetch failed|ENOTFOUND|ECONNREFUSED|network/i.test(readError.message)) {
      // Free-tier projects pause after a week idle, which looks exactly like a
      // typo in the URL until you check the dashboard.
      bad(
        'Could not reach that project',
        'Check the URL is right, and that the project is not paused ' +
          '(free projects pause after ~1 week idle — open the dashboard to wake it).',
      );
    } else if (readError.code === 'PGRST205' || /does not exist/i.test(readError.message)) {
      bad(
        'Tables are missing from this project',
        'Run supabase/schema.sql in the SQL editor of THIS project.',
      );
    } else if (/schema must be one of/i.test(readError.message)) {
      bad(
        `Schema "${schema}" is not exposed`,
        'Settings → API → Exposed schemas → add it.',
      );
    } else {
      bad('Cannot read the beers table', readError.message);
    }
  } else {
    ok('Database reachable', `${count ?? 0} beers logged`);

    const { count: people } = await db
      .from('members')
      .select('id', { count: 'exact', head: true });
    ok('Members table readable', `${people ?? 0} people`);

    // Prove log_beer() exists without creating anything: a random member id
    // cannot satisfy the foreign key, so a working function always rejects it.
    // The point is *which* error comes back.
    const { error: fnError } = await db.rpc('log_beer', {
      p_member: '00000000-0000-0000-0000-000000000000',
      p_photo: 'doctor-probe.jpg',
      p_caption: null,
      p_drank_at: null,
      p_idem: null,
    });

    if (!fnError) {
      warn('log_beer() accepted a probe row', 'Unexpected — check the beers table.');
    } else if (fnError.code === '23503') {
      ok('Numbering functions installed', 'log_beer() rejected the probe as expected');
    } else if (fnError.code === 'PGRST202' || /could not find the function/i.test(fnError.message)) {
      bad('log_beer() is missing', 'Re-run supabase/schema.sql — the functions did not install.');
    } else {
      warn('log_beer() responded unexpectedly', `${fnError.code}: ${fnError.message}`);
    }
  }

  const { data: buckets, error: bucketError } = await db.storage.listBuckets();
  if (bucketError) {
    warn('Could not list storage buckets', bucketError.message);
  } else {
    const bucket = buckets?.find((b) => b.name === 'beers');
    if (!bucket) {
      bad(
        'Storage bucket "beers" is missing',
        'Storage → New bucket → name it "beers" → turn Public bucket ON.',
      );
    } else if (!bucket.public) {
      bad('Bucket "beers" is not public', 'Photos will not load. Make it public.');
    } else {
      ok('Photo bucket', 'exists and is public');
    }
  }
}

// --- Report ----------------------------------------------------------------

const mark = { ok: '  ✓', warn: '  !', bad: '  ✗' };
console.log('\n1000 Beers — setup check\n');
for (const [level, message, detail] of results) {
  console.log(`${mark[level]} ${message}`);
  if (detail) console.log(`      ${detail}`);
}

if (failed) {
  console.log('\nNot ready yet — fix the ✗ items above.\n');
  process.exit(1);
}

console.log('\nAll good. Run `npm run dev` and log a beer.\n');
