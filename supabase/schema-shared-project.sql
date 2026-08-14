-- 1000 Beers — isolated install for a SHARED Supabase project
--
-- Use this INSTEAD of schema.sql when the project already hosts another app and
-- `members` / `beers` would collide. Everything lands in a dedicated Postgres
-- schema called `beers1000`, so it cannot touch anything already in `public`.
--
-- TWO EXTRA STEPS, both required:
--
--   1. Supabase Dashboard -> Settings -> API -> "Exposed schemas":
--      add `beers1000` alongside `public`. Without this the API returns
--      "schema must be one of the following" on every request.
--
--   2. In .env.local set:  SUPABASE_SCHEMA=beers1000
--
-- The storage bucket is shared-safe already: buckets are namespaced by name,
-- and this app only ever touches the one called "beers".

create schema if not exists beers1000;
set search_path to beers1000, public;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists members (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,
  emoji       text,
  created_at  timestamptz not null default now()
);

create table if not exists beers (
  id              uuid primary key default gen_random_uuid(),
  member_id       uuid not null references members(id) on delete cascade,
  beer_number     integer not null,
  photo_path      text not null,
  caption         text,
  drank_at        timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  idempotency_key uuid unique
);

-- Live beers must have unique, gapless numbers. Deleted rows are excluded so a
-- soft-deleted beer does not collide with the renumbering that follows it.
create unique index if not exists beers_number_live_idx
  on beers (beer_number) where deleted_at is null;

create index if not exists beers_drank_at_idx on beers (drank_at desc) where deleted_at is null;
create index if not exists beers_member_idx   on beers (member_id)     where deleted_at is null;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
-- RLS is on with NO policies, so the anon/public key can read and write
-- nothing. Every access goes through the Next.js server using the service role
-- key, which bypasses RLS. That is what makes the admin checks meaningful --
-- otherwise anyone could hit Supabase directly and skip our rules.

alter table members enable row level security;
alter table beers   enable row level security;

-- ---------------------------------------------------------------------------
-- log_beer() -- the one piece of real concurrency control
-- ---------------------------------------------------------------------------
-- A sequence would leave gaps when an upload fails, and reading max()+1 from
-- application code races when two friends log at the same moment. Either way
-- count(*) and max(beer_number) drift apart, which is the exact bug this site
-- exists to fix. The transaction-scoped advisory lock serializes assignment;
-- concurrent callers queue for microseconds.

create or replace function log_beer(
  p_member    uuid,
  p_photo     text,
  p_caption   text,
  p_drank_at  timestamptz,
  p_idem      uuid default null
) returns beers as $$
declare
  v_next int;
  v_row  beers;
begin
  -- Idempotency: a double-tapped submit reuses the first result instead of
  -- logging a second beer.
  if p_idem is not null then
    select * into v_row from beers where idempotency_key = p_idem;
    if found then
      return v_row;
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('beer_number'));

  select coalesce(max(beer_number), 0) + 1
    into v_next
    from beers
   where deleted_at is null;

  insert into beers (member_id, beer_number, photo_path, caption, drank_at, idempotency_key)
  values (p_member, v_next, p_photo, nullif(btrim(coalesce(p_caption, '')), ''),
          coalesce(p_drank_at, now()), p_idem)
  returning * into v_row;

  return v_row;
end;
$$ language plpgsql security definer set search_path = beers1000, public;

-- ---------------------------------------------------------------------------
-- renumber_beers() -- ordering by when the beer was drunk, not entered
-- ---------------------------------------------------------------------------
-- Backfilling history enters beers out of order: you might add a beer from
-- March on Tuesday and one from January on Wednesday. Insertion order is
-- meaningless, so after a backfill the whole log is renumbered by drank_at.
-- The _locked variant assumes the caller already holds the advisory lock.

create or replace function renumber_beers_locked() returns void as $$
begin
  -- Pass 1: park every live beer in negative number space.
  --
  -- This looks redundant but is not. Postgres enforces a unique index per row
  -- as the row is written, not at end-of-statement, so a single UPDATE that
  -- reorders beers explodes with a duplicate key error the moment two of them
  -- swap positions. A partial index cannot be declared DEFERRABLE, so the fix
  -- is to vacate the positive range first. Negatives cannot collide with the
  -- positives we are about to assign.
  update beers
     set beer_number = -beer_number
   where deleted_at is null
     and beer_number > 0;

  -- Pass 2: assign 1..n in the order the beers were actually drunk.
  with ordered as (
    select id, row_number() over (order by drank_at, created_at, id) as n
      from beers
     where deleted_at is null
  )
  update beers b
     set beer_number = o.n
    from ordered o
   where b.id = o.id;
end;
$$ language plpgsql security definer set search_path = beers1000, public;

create or replace function renumber_beers() returns void as $$
begin
  perform pg_advisory_xact_lock(hashtext('beer_number'));
  perform renumber_beers_locked();
end;
$$ language plpgsql security definer set search_path = beers1000, public;

-- ---------------------------------------------------------------------------
-- delete_beer() / restore_beer()
-- ---------------------------------------------------------------------------
-- Deleting is soft, and closes the hole it leaves so the numbers stay gapless.

create or replace function delete_beer(p_id uuid) returns void as $$
begin
  perform pg_advisory_xact_lock(hashtext('beer_number'));

  update beers set deleted_at = now() where id = p_id and deleted_at is null;

  if not found then
    return;
  end if;

  -- Closes the hole. Renumbering the whole log rather than decrementing
  -- everything above the gap keeps one definition of "correct numbering" in
  -- the codebase, and at 1000 rows the cost is irrelevant.
  perform renumber_beers_locked();
end;
$$ language plpgsql security definer set search_path = beers1000, public;

create or replace function restore_beer(p_id uuid) returns void as $$
declare
  v_parked int;
begin
  perform pg_advisory_xact_lock(hashtext('beer_number'));

  -- The restored beer still carries the number it had before deletion, and
  -- some other beer has since been renumbered into that slot. Un-deleting it
  -- directly would violate the unique index, so park it below the live range
  -- first (live numbers are always >= 1, so this cannot collide) and let the
  -- renumber put it back in chronological position.
  select coalesce(min(beer_number), 1) - 1
    into v_parked
    from beers
   where deleted_at is null;

  update beers
     set deleted_at = null,
         beer_number = v_parked
   where id = p_id
     and deleted_at is not null;

  if not found then
    return;
  end if;

  perform renumber_beers_locked();
end;
$$ language plpgsql security definer set search_path = beers1000, public;

-- ---------------------------------------------------------------------------
-- merge_members() -- fixes "Matt" and "matt " becoming two people
-- ---------------------------------------------------------------------------

create or replace function merge_members(p_from uuid, p_into uuid) returns void as $$
begin
  if p_from = p_into then
    return;
  end if;
  update beers set member_id = p_into where member_id = p_from;
  delete from members where id = p_from;
end;
$$ language plpgsql security definer set search_path = beers1000, public;

-- ---------------------------------------------------------------------------
-- Storage bucket for the photos
-- ---------------------------------------------------------------------------
-- Public-read so <img> works without signing every tile, but writes only ever
-- happen through short-lived signed upload URLs minted by our server.

insert into storage.buckets (id, name, public)
values ('beers', 'beers', true)
on conflict (id) do update set public = true;
