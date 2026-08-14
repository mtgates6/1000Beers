#!/usr/bin/env bash
#
# Proves the beer-numbering invariant holds under real concurrency.
#
# The single-session checks in verify.sql cannot catch a race, because a race
# needs genuinely simultaneous connections. This fires N of them at once and
# asserts that count(*), max(beer_number) and the number of distinct numbers
# all agree -- i.e. every beer got its own consecutive number.
#
# Usage (against a SCRATCH database, never your live one):
#   psql "$DATABASE_URL" -f supabase/schema.sql
#   DATABASE_URL=postgres://... ./supabase/verify-concurrency.sh 20

set -euo pipefail

CONCURRENCY="${1:-20}"
: "${DATABASE_URL:?Set DATABASE_URL to a scratch database}"

echo "Resetting and firing ${CONCURRENCY} concurrent log_beer() calls…"

psql "$DATABASE_URL" -q -c "delete from beers; delete from members;"
psql "$DATABASE_URL" -q -c "insert into members (name, slug) values ('Racer', 'racer');"
MEMBER=$(psql "$DATABASE_URL" -tAc "select id from members where slug = 'racer';")

for i in $(seq 1 "$CONCURRENCY"); do
  psql "$DATABASE_URL" -q -c \
    "select log_beer('${MEMBER}', 'race${i}.jpg', null, now(), null);" >/dev/null 2>&1 &
done
wait

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "
do \$\$
declare
  v_count int; v_max int; v_distinct int; v_expected int := ${CONCURRENCY};
begin
  select count(*), max(beer_number), count(distinct beer_number)
    into v_count, v_max, v_distinct
    from beers where deleted_at is null;

  if v_count <> v_expected then
    raise exception 'Expected % beers, got %', v_expected, v_count;
  end if;
  if v_max <> v_expected then
    raise exception 'Highest number is % but there are % beers -- they have drifted apart',
      v_max, v_count;
  end if;
  if v_distinct <> v_expected then
    raise exception 'Duplicate beer numbers: % rows but only % distinct numbers',
      v_count, v_distinct;
  end if;

  raise notice 'PASS  % concurrent logs -> numbers 1..% with no gaps or duplicates',
    v_expected, v_expected;
end \$\$;
"
