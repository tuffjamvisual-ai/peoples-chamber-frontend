#!/bin/bash
# ENTRY 893 (T2: an M7 reload test). Proves on a throwaway local database that the IPSA yearly reload pattern
# (scripts/sync-ipsa-expenses-detail.js: keep first_seen_at aside, DELETE the year, reload, put first_seen_at back) leaves
# first_seen_at unchanged for claims already seen, gives a new claim the load time, and moves updated_at on every reload.
# So the MP page's expenses 'Updated' line reads first_seen_at, not updated_at. Uses only the local Postgres (PSQL, PGHOST,
# PGPORT); the test database is created and dropped by this script.
set -u
PSQL=${PSQL:-/opt/homebrew/opt/postgresql@17/bin/psql}; H=${PGHOST:-/Users/johnnybot/.opengovt-localdb}; PORT=${PGPORT:-55432}
DB=t1_test_ipsa_893_$$
q(){ "$PSQL" -h "$H" -p "$PORT" -U postgres -X -q -At -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
"$PSQL" -h "$H" -p "$PORT" -U postgres -X -q -c "CREATE DATABASE $DB" || exit 2
trap '"$PSQL" -h "$H" -p "$PORT" -U postgres -X -q -c "DROP DATABASE IF EXISTS $DB"' EXIT
q "CREATE TABLE mp_expenses_detail (id serial, member_id int, year text, claim_number text, amount numeric, first_seen_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now())"
reload(){ # the script's pattern, with the year's rows given as VALUES
  q "BEGIN;
CREATE TEMP TABLE keep_first_seen ON COMMIT DROP AS SELECT member_id, claim_number, min(first_seen_at) AS first_seen_at FROM mp_expenses_detail WHERE year = '2025_26' AND claim_number IS NOT NULL GROUP BY member_id, claim_number;
DELETE FROM mp_expenses_detail WHERE year = '2025_26';
INSERT INTO mp_expenses_detail (member_id, year, claim_number, amount) VALUES $1;
UPDATE mp_expenses_detail d SET first_seen_at = k.first_seen_at FROM keep_first_seen k WHERE d.year = '2025_26' AND d.member_id = k.member_id AND d.claim_number = k.claim_number AND d.first_seen_at <> k.first_seen_at;
COMMIT;"; }
# T2: the pattern tested here must still be the script's own: these lines must be in scripts/sync-ipsa-expenses-detail.js.
S="$(cd "$(dirname "$0")/../.." && pwd)/scripts/sync-ipsa-expenses-detail.js"
for line in "CREATE TEMP TABLE keep_first_seen ON COMMIT DROP AS" "SELECT member_id, claim_number, min(first_seen_at) AS first_seen_at FROM mp_expenses_detail" "DELETE FROM mp_expenses_detail WHERE year = '\${year}';" "UPDATE mp_expenses_detail d SET first_seen_at = k.first_seen_at FROM keep_first_seen k"; do
  grep -qF "$line" "$S" || { echo "FAIL the script no longer holds: $line"; exit 1; }
done
echo "ok   the script still holds the tested SQL (4 lines)"
ok=0; bad=0; t(){ if [ "$2" = "$3" ]; then ok=$((ok+1)); echo "ok   $1"; else bad=$((bad+1)); echo "FAIL $1 (got '$2', want '$3')"; fi; }
reload "(1,'2025_26','A1',10),(1,'2025_26','A2',20)"
F1=$(q "SELECT max(first_seen_at) FROM mp_expenses_detail"); U1=$(q "SELECT max(updated_at) FROM mp_expenses_detail")
sleep 1.2
reload "(1,'2025_26','A1',10),(1,'2025_26','A2',20)"
t "unchanged reload: first_seen_at stays" "$(q "SELECT max(first_seen_at) FROM mp_expenses_detail")" "$F1"
t "unchanged reload: updated_at moves (a run time)" "$( [ "$(q "SELECT max(updated_at) FROM mp_expenses_detail")" != "$U1" ] && echo moved )" "moved"
sleep 1.2
reload "(1,'2025_26','A1',10),(1,'2025_26','A2',20),(1,'2025_26','A3',30)"
t "a new claim moves first_seen_at" "$( [ "$(q "SELECT max(first_seen_at) FROM mp_expenses_detail")" != "$F1" ] && echo moved )" "moved"
t "the old claims keep their first time" "$(q "SELECT count(*) FROM mp_expenses_detail WHERE claim_number IN ('A1','A2') AND first_seen_at = '$F1'")" "2"
echo "$ok ok, $bad failed"; [ $bad = 0 ]
