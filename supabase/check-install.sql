-- Did the install land cleanly?
--
-- Run this in the Supabase SQL editor right after schema.sql. It is read-only.
--
-- The reason this exists: schema.sql uses `create table if not exists`, which
-- silently does NOTHING if a table of that name already exists. In a fresh
-- project that is harmless. In a project you already use for something else, a
-- pre-existing `members` or `beers` table would mean this app quietly starts
-- reading and writing your other app's data. This check catches that before a
-- single beer gets logged.

do $$
declare
  v_missing text[] := '{}';
  v_fn      text;
  v_beers   int;
  v_members int;
  v_shape   int;
  v_bucket  boolean;
begin
  -- --- Tables exist? --------------------------------------------------------
  if to_regclass('public.members') is null then
    raise exception 'FAIL  members table is missing -- schema.sql did not run';
  end if;
  if to_regclass('public.beers') is null then
    raise exception
      'FAIL  beers table is missing. Either schema.sql was not run, or it '
      'errored partway -- most often because a "members" table already existed '
      'in this project with a different shape. Scroll up in the SQL editor for '
      'the original error, and see the README section on sharing a project.';
  end if;
  raise notice 'OK    both tables exist';

  -- --- Are they OURS, or something that was already here? -------------------
  select count(*) into v_shape
    from information_schema.columns
   where table_schema = 'public' and table_name = 'beers'
     and column_name in ('beer_number', 'photo_path', 'idempotency_key', 'drank_at');

  if v_shape < 4 then
    raise exception
      'FAIL  a "beers" table already existed in this project and is not this '
      'app''s. Do not use this project as-is -- rename the existing table, or '
      'install into a dedicated schema (see README).';
  end if;
  raise notice 'OK    beers table has this app''s columns, not someone else''s';

  select count(*) into v_shape
    from information_schema.columns
   where table_schema = 'public' and table_name = 'members'
     and column_name in ('slug', 'emoji');

  if v_shape < 2 then
    raise exception
      'FAIL  a "members" table already existed in this project and is not this '
      'app''s. See README before continuing.';
  end if;
  raise notice 'OK    members table has this app''s columns';

  -- --- Functions ------------------------------------------------------------
  foreach v_fn in array array[
    'log_beer', 'delete_beer', 'restore_beer',
    'renumber_beers', 'renumber_beers_locked', 'merge_members'
  ] loop
    if not exists (select 1 from pg_proc where proname = v_fn) then
      v_missing := v_missing || v_fn;
    end if;
  end loop;

  if array_length(v_missing, 1) > 0 then
    raise exception 'FAIL  missing functions: % -- re-run schema.sql',
      array_to_string(v_missing, ', ');
  end if;
  raise notice 'OK    all 6 numbering functions installed';

  -- --- The index that keeps numbers unique ----------------------------------
  if not exists (select 1 from pg_indexes
                  where schemaname = 'public' and indexname = 'beers_number_live_idx') then
    raise exception 'FAIL  beers_number_live_idx is missing -- re-run schema.sql';
  end if;
  raise notice 'OK    unique numbering index in place';

  -- --- Photo bucket ---------------------------------------------------------
  select exists (select 1 from storage.buckets where id = 'beers') into v_bucket;
  if not v_bucket then
    raise warning 'MISSING  storage bucket "beers" -- create it by hand: '
      'Storage -> New bucket -> name "beers" -> Public bucket ON';
  else
    raise notice 'OK    photo bucket exists';
  end if;

  -- --- Existing data? -------------------------------------------------------
  select count(*) into v_beers   from beers;
  select count(*) into v_members from members;

  if v_beers > 0 or v_members > 0 then
    raise warning 'NOTE  tables are not empty: % beers, % people. Expected on a '
      're-run; surprising on a first install.', v_beers, v_members;
  else
    raise notice 'OK    tables are empty and ready';
  end if;

  raise notice '';
  raise notice 'Install looks good. Next: copy your API keys into .env.local.';
end $$;
