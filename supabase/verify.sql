-- Verification for the beer-numbering invariants.
--
-- Run against a scratch Postgres database (NOT your live one):
--   psql -f supabase/schema.sql -f supabase/verify.sql
--
-- Every check raises an exception if it fails, so a clean run means the
-- numbering guarantees hold: count(*) always equals max(beer_number), and the
-- live numbers always run 1..n with no gaps and no duplicates.

do $$
declare
  v_matt uuid;
  v_sam  uuid;
  v_id   uuid;
  v_count int;
  v_max   int;
  v_distinct int;
begin
  -- Clean slate.
  delete from beers;
  delete from members;

  insert into members (name, slug) values ('Matt', 'matt') returning id into v_matt;
  insert into members (name, slug) values ('Sam',  'sam')  returning id into v_sam;

  -- --- Sequential numbering -------------------------------------------------
  for i in 1..5 loop
    perform log_beer(v_matt, 'p' || i || '.jpg', null, now() - (5 - i) * interval '1 day', null);
  end loop;

  select count(*), max(beer_number) into v_count, v_max from beers where deleted_at is null;
  if v_count <> 5 or v_max <> 5 then
    raise exception 'Sequential numbering: expected 5/5, got %/%', v_count, v_max;
  end if;
  raise notice 'PASS  sequential numbering 1..5';

  -- --- Idempotency ----------------------------------------------------------
  declare
    v_key uuid := gen_random_uuid();
    v_first int;
    v_second int;
  begin
    select beer_number into v_first  from log_beer(v_matt, 'dup.jpg', null, now(), v_key);
    select beer_number into v_second from log_beer(v_matt, 'dup.jpg', null, now(), v_key);

    if v_first <> v_second then
      raise exception 'Idempotency: double submit created two beers (% and %)', v_first, v_second;
    end if;

    select count(*) into v_count from beers where deleted_at is null;
    if v_count <> 6 then
      raise exception 'Idempotency: expected 6 beers, got %', v_count;
    end if;
    raise notice 'PASS  double-tapped submit logs one beer';
  end;

  -- --- Delete closes the gap ------------------------------------------------
  select id into v_id from beers where beer_number = 3 and deleted_at is null;
  perform delete_beer(v_id);

  select count(*), max(beer_number), count(distinct beer_number)
    into v_count, v_max, v_distinct
    from beers where deleted_at is null;

  if v_count <> 5 or v_max <> 5 or v_distinct <> 5 then
    raise exception 'Delete: expected 5 gapless beers, got count=% max=% distinct=%',
      v_count, v_max, v_distinct;
  end if;
  raise notice 'PASS  delete closes the gap (count = max = 5)';

  -- --- Restore puts it back in date order -----------------------------------
  perform restore_beer(v_id);
  select count(*), max(beer_number), count(distinct beer_number)
    into v_count, v_max, v_distinct
    from beers where deleted_at is null;

  if v_count <> 6 or v_max <> 6 or v_distinct <> 6 then
    raise exception 'Restore: expected 6 gapless beers, got count=% max=% distinct=%',
      v_count, v_max, v_distinct;
  end if;
  raise notice 'PASS  restore reinstates without gaps';

  -- --- Backfill ordering ----------------------------------------------------
  -- The case a naive implementation gets wrong: entering an OLD beer now must
  -- renumber it into its chronological position, not append it to the end.
  delete from beers;

  perform log_beer(v_matt, 'newest.jpg', null, '2026-03-10 20:00+00', null);
  perform log_beer(v_sam,  'oldest.jpg', null, '2026-01-05 20:00+00', null);
  perform log_beer(v_matt, 'middle.jpg', null, '2026-02-14 20:00+00', null);
  perform renumber_beers();

  if (select photo_path from beers where beer_number = 1) <> 'oldest.jpg'
     or (select photo_path from beers where beer_number = 2) <> 'middle.jpg'
     or (select photo_path from beers where beer_number = 3) <> 'newest.jpg' then
    raise exception 'Backfill: beers are not in drank_at order';
  end if;
  raise notice 'PASS  backfill numbers by date drunk, not date entered';

  -- --- Reordering does not trip the unique index ----------------------------
  -- Two beers swapping positions is the case that breaks a single-pass UPDATE.
  update beers set drank_at = '2026-04-01 20:00+00' where photo_path = 'oldest.jpg';
  perform renumber_beers();

  if (select beer_number from beers where photo_path = 'oldest.jpg') <> 3 then
    raise exception 'Reorder: moved beer did not land last';
  end if;

  select count(*), count(distinct beer_number) into v_count, v_distinct
    from beers where deleted_at is null;
  if v_count <> v_distinct then
    raise exception 'Reorder: duplicate numbers after renumbering';
  end if;
  raise notice 'PASS  full reorder without unique-index violation';

  -- --- Merging members ------------------------------------------------------
  perform merge_members(v_sam, v_matt);
  if exists (select 1 from members where id = v_sam) then
    raise exception 'Merge: source member still exists';
  end if;
  if exists (select 1 from beers where member_id = v_sam) then
    raise exception 'Merge: beers left behind on the deleted member';
  end if;
  raise notice 'PASS  merge moves every beer and removes the duplicate';

  -- --- Photo-less beers -----------------------------------------------------
  -- Beers logged from a phone Shortcut may carry no image. They must still get
  -- a number and still count.
  delete from beers;

  perform log_beer(v_matt, null, null, now(), null, 'shortcut');
  perform log_beer(v_matt, 'has-photo.jpg', null, now(), null, 'web');

  select count(*), max(beer_number) into v_count, v_max
    from beers where deleted_at is null;

  if v_count <> 2 or v_max <> 2 then
    raise exception 'Photo-less: expected 2 numbered beers, got count=% max=%',
      v_count, v_max;
  end if;

  if (select count(*) from beers where photo_path is null) <> 1 then
    raise exception 'Photo-less: the null-photo beer did not persist';
  end if;

  if (select source from beers where photo_path is null) <> 'shortcut' then
    raise exception 'Photo-less: source was not recorded';
  end if;
  raise notice 'PASS  photo-less beers still number and count';

  -- --- Empty string is not a photo ------------------------------------------
  -- The route sends '' rather than null if a form field is left blank, and an
  -- empty string would render as a broken image on the wall.
  delete from beers;
  perform log_beer(v_matt, '   ', null, now(), null, 'shortcut');

  if (select photo_path from beers limit 1) is not null then
    raise exception 'Photo-less: blank photo string was stored instead of null';
  end if;
  raise notice 'PASS  blank photo strings normalise to null';

  -- --- Numbering is unaffected by mixed photo/photo-less --------------------
  delete from beers;
  for i in 1..6 loop
    perform log_beer(
      v_matt,
      case when i % 2 = 0 then 'p' || i || '.jpg' else null end,
      null, now() - (6 - i) * interval '1 hour', null,
      case when i % 2 = 0 then 'web' else 'shortcut' end
    );
  end loop;

  select count(*), max(beer_number), count(distinct beer_number)
    into v_count, v_max, v_distinct
    from beers where deleted_at is null;

  if v_count <> 6 or v_max <> 6 or v_distinct <> 6 then
    raise exception 'Mixed sources: numbering broke -- count=% max=% distinct=%',
      v_count, v_max, v_distinct;
  end if;
  raise notice 'PASS  mixed photo and photo-less beers stay gapless';

  raise notice '';
  raise notice 'All invariant checks passed.';
end $$;
