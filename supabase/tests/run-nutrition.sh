#!/usr/bin/env bash
set -euo pipefail
# Own a throwaway cluster with a private socket; never read a production DSN.
source_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
temp="$(mktemp -d "${TMPDIR:-/tmp}/growth-nutrition-postgres.XXXXXX")"
cleanup(){ pg_ctl -D "$temp/data" -m immediate -w stop >/dev/null 2>&1 || true; rm -rf "$temp"; }
trap cleanup EXIT
mkdir "$temp/socket"
initdb -D "$temp/data" --auth=trust --no-locale -E UTF8 >"$temp/init.log" 2>&1
pg_ctl -D "$temp/data" -l "$temp/server.log" -o "-k '$temp/socket' -p 55447 -h ''" -w start >"$temp/start.log" 2>&1
run_sql(){
  if ! psql -X -h "$temp/socket" -p 55447 -d "${2:-postgres}" -v ON_ERROR_STOP=1 -q -t -A -f "$1" >"$temp/check.log" 2>&1;then cat "$temp/check.log";return 1;fi
  sed -n '/assertions passed/p' "$temp/check.log"
}
# Upgrade path: every earlier migration's fresh-install schema, then this migration (twice, to prove it reruns).
python3 - "$source_dir" "$temp" <<'PY'
from pathlib import Path
import sys
source,temp=map(Path,sys.argv[1:])
prior=(source/'schema.sql').read_text().split('\n-- Nutrition and machine photos (fresh-install copy of migration).\n')[0]
(temp/'prior-schema.sql').write_text(prior)
(temp/'fresh-bootstrap.sql').write_text('\n'.join(line for line in (source/'tests/bootstrap.sql').read_text().splitlines() if not line.startswith('create role ')))
PY
run_sql "$source_dir/tests/bootstrap.sql"
run_sql "$source_dir/tests/storage_standin.sql"
run_sql "$temp/prior-schema.sql"
run_sql "$source_dir/migrations/20261219000000_nutrition_and_machine_photos.sql"
run_sql "$source_dir/migrations/20261219000000_nutrition_and_machine_photos.sql"
run_sql "$source_dir/tests/nutrition.sql"
# Fresh install: schema.sql alone.
createdb -h "$temp/socket" -p 55447 nutrition_fresh
run_sql "$temp/fresh-bootstrap.sql" nutrition_fresh
run_sql "$source_dir/tests/storage_standin.sql" nutrition_fresh
run_sql "$source_dir/schema.sql" nutrition_fresh
run_sql "$source_dir/tests/nutrition.sql" nutrition_fresh
