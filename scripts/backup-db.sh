#!/bin/sh
# Backup the Hokm Arena Postgres database.
#
# Usage:  DATABASE_URL=postgres://... ./scripts/backup-db.sh [output.sql]
#
# Writes a plain-SQL dump (schema + data) to the given path, defaulting to
# backups/hokm-<date>.sql. In plain SQL mode so the restore script can pipe it
# back with psql — no pg_restore needed.
set -eu

OUT="${1:-backups/hokm-$(date +%Y%m%d-%H%M%S).sql}"

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is not set — nothing to back up (in-memory mode keeps no data)." >&2
  exit 1
fi
if ! command -v pg_dump >/dev/null 2>&1; then
  echo "pg_dump not found. Install postgresql-client first." >&2
  exit 1
fi

mkdir -p "$(dirname "$OUT")"
pg_dump "$DATABASE_URL" --no-owner --no-privileges --file "$OUT"
echo "Backup written to $OUT ($(wc -c < "$OUT" | tr -d ' ') bytes)"
