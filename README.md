# 🍺 1000 Beers

A collective beer counter for a group chat trying to drink 1000 of them.

Everyone still photographs every beer — that part was always the fun bit. The site
just takes over the counting, so nobody has to scroll back through the chat to
work out what number they're on.

- **No login.** First visit asks your name. That's the whole signup.
- **A photo per beer**, required, same as the chat rule.
- **The site assigns the number**, so two people logging at once can't collide.
- **Admin password** for fixing mistakes and importing the backlog.

## Screens

| Route | What it is |
|---|---|
| `/` | Progress: a pint glass that fills up, pace, projected finish, milestones, latest beers |
| `/log` | Photo → name → done |
| `/wall` | Every beer, newest first |
| `/leaderboard` | Standings, badges, streaks, and some unserious unit conversions |
| `/admin` | Unlisted. Edit, delete, restore, merge people, import history |

## Setup

You need a free [Supabase](https://supabase.com) project and, to put it online,
a free [Vercel](https://vercel.com) account.

### 1. Create the database

In your Supabase project, open **SQL Editor → New query**, paste the whole of
[`supabase/schema.sql`](supabase/schema.sql), and run it. That creates the
tables, the numbering functions, and the photo bucket. It's safe to re-run.

Then paste [`supabase/check-install.sql`](supabase/check-install.sql) and run
that too. It's read-only and confirms everything landed — worth the ten seconds,
especially if you're reusing a project (see below).

<details>
<summary><b>Reusing a Supabase project that already has another app in it</b></summary>

The free plan allows 2 projects, so you may not have a spare one. This app is
small enough to live inside an existing project — but with one real hazard.

`schema.sql` uses `create table if not exists`. If that project already has a
table called `members` or `beers`, the create **silently does nothing**, and
this app would then start reading and writing your other app's data. In practice
it usually fails loudly instead (the foreign key won't match), but "usually" is
not good enough for someone else's production data.

So: **run `check-install.sql` and believe what it tells you.**

- **It passes** → nothing collided. You're done, carry on to step 2.
- **It fails** → use
  [`supabase/schema-shared-project.sql`](supabase/schema-shared-project.sql)
  instead. Identical, except everything lands in a dedicated `beers1000`
  Postgres schema that cannot touch `public`. Two extra steps come with it:
  1. **Settings → API → Exposed schemas**: add `beers1000` next to `public`.
     Skip this and every request fails with "schema must be one of the following".
  2. Set `SUPABASE_SCHEMA=beers1000` in `.env.local`.

Either way the photo bucket is already safe — buckets are namespaced by name and
this app only ever touches the one called `beers`.

Worth knowing about shared quotas: the free tier gives **1GB of storage and 5GB
of egress per project**, shared with whatever else lives there. A full 1000
beers is about 200MB of photos, so there's room — but it isn't free real estate
if the other app is already storage-heavy.

</details>

### 2. Configure the app

```bash
cp .env.example .env.local
./scripts/install-hooks.sh   # blocks committing secrets by accident
```

Real values go in **`.env.local`**, which is gitignored. `.env.example` is
committed, so anything pasted there ends up in the repo — and the `service_role`
key bypasses every access rule in the database, so a leaked one means rotating it
in Supabase, not just deleting the file. The hook above catches this before it
happens.

Fill in:

- `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` — Supabase
  **Project Settings → API**. Use the *service role* key, not the anon key.
- `ADMIN_PASSCODE` — whatever you want. Only you need it.
- `ADMIN_SESSION_SECRET` — `openssl rand -base64 32`

Set `GROUP_TZ` to your timezone if the group isn't on US Eastern; it decides
what counts as "a day" for streaks.

### 3. Check it, then run it

```bash
npm install
npm run doctor   # verifies your keys, the schema, and the photo bucket
npm run dev
```

`npm run doctor` is worth running first — it catches the setup mistakes that
otherwise show up much later as an empty page or a failed upload: the anon key
pasted where the service role key goes, a key from a different project than the
URL, the schema installed in the wrong project, a paused project, or a missing
photo bucket.

Open <http://localhost:3000>. To try the camera flow properly, open it on your
phone at `http://<your-computer's-ip>:3000` on the same wifi.

### 4. Deploy

Push to GitHub, import the repo at [vercel.com/new](https://vercel.com/new), and
paste the same env vars into **Settings → Environment Variables**. Add
`NEXT_PUBLIC_SITE_URL` with your real domain so link previews unfurl correctly.

Then send the link to the group chat. Everyone types their name and starts logging.

## Logging from the group chat

**There is no iMessage API.** Apple provides no webhooks and no server-side
access, so nothing can watch a group chat and log beers automatically. The only
way to *read* iMessage is software running on a Mac signed into it. Anyone
promising otherwise is describing a Mac bridge.

What this does instead is get it down to one tap without leaving the chat.

Each person opens **Phone** in the nav and follows four steps (~2 min) to build
an iOS Shortcut with three actions. After that: post the photo in the chat as
normal, long-press it → **Share** → **Log Beer**, and a notification comes back
with the official number — which is the one to type in the chat.

The Shortcut also runs from the Home Screen, the Action Button or a Back Tap.
On Android, or if Shortcuts is too fiddly, the same setup page gives a personal
link with one big button that can be added to the home screen.

Notes:

- **Photos are optional on this path.** By default a Shortcut-logged beer has no
  picture and shows on the wall as a numbered tile. The setup page explains the
  one extra action that includes the photo, per person.
- **The links are personal** — they log beers as whoever they belong to. Don't
  paste one in the group chat. There's a regenerate button if one leaks.
- **Repeat sends within 15 seconds count once**, so a Shortcut retrying on bad
  signal can't invent a beer. A genuine quick second beer still counts.

## Importing the beers you've already drunk

1. Save the photos out of the group chat to your camera roll.
2. Go to `/admin`, enter your passcode, hit **Import old beers**.
3. Select them all at once. Each becomes a row — pick who drank it, check the
   date (usually already filled in from the photo), and hit import.

Beers are numbered **by when they were drunk**, not when you entered them, so it
doesn't matter what order you work through the backlog. The importer renumbers
everything when it finishes.

One thing to know: because the numbers settle as history goes in, *who drank beer
#500* can change mid-import. Wait until you're done before announcing it.

If getting the photos out of the chat turns out to be a pain, it's fine to skip
the history and just start from today — the wall will only show beers from here on.

## Notes on how it works

**Numbering.** Beer numbers are assigned by a Postgres function holding an
advisory lock, not by the app. Two people logging at the same second get
consecutive numbers, and `count(*)` always equals the highest number. Deleting a
beer soft-deletes it and closes the gap, so the invariant survives mistakes.

**Photos** go from the browser straight to Supabase Storage using a short-lived
signed URL, never through the server. Vercel caps request bodies at 4.5MB, which
a phone photo can exceed. They're downscaled to ~1600px in the browser first,
with EXIF rotation baked in so portrait shots aren't sideways — and if the
browser can't decode the file at all (an iPhone `.heic` in desktop Chrome), the
original is uploaded untouched rather than a blank image.

**Security is deliberately light.** The site is public and anyone with the link
can log a beer; that's the trade for zero friction. Guardrails: writes are rate
limited, deletes are soft and restorable, and admin actions are enforced
server-side rather than by hiding buttons. Row Level Security is on with no
policies, so the public Supabase key can't read or write anything directly.

## Tests

```bash
npm test
```

Covers the fiddly parts: drinking-day bucketing across the 4am rollover and
across timezones, streaks, pace, ranking with ties, and badge rules.

The database invariants have their own checks, which need a **scratch Postgres
database** — never point these at your live one, they delete every row:

```bash
psql "$DATABASE_URL" -f supabase/schema.sql
psql "$DATABASE_URL" -f supabase/verify.sql          # numbering, delete, restore, backfill order, merge
DATABASE_URL=... ./supabase/verify-concurrency.sh 20 # 20 simultaneous logs
```

The concurrency one is the important one: it fires 20 real connections at once
and asserts the beers come out numbered 1–20 with no gaps or duplicates.

## Stack

Next.js (App Router) · TypeScript · Tailwind · Supabase Postgres + Storage · Vercel
