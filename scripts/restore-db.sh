#!/bin/sh
# Restore the Hokm Arena Postgres database from a plain-SQL dump.
#
# Usage: DATABASE_URL=postgres://... ./scripts/restore-db.sh backups/hokm-....sql
#
# WARNING: the dump contains CREATE TABLE statements; restoring into a
# database that already has the tables will fail. Truncate/drop them first
# (psql "$DATABASE_URL" -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
# or restore into a fresh database.
set -eu

IN="${1:-}"

if [ -z "$IN" ]; then
  echo "Usage: $0 <dump.sql>" >&2
  exit 1
fi
if [ ! -f "$IN" ]; then
  echo "File not found: $IN" >&2
  exit 1
fi
if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is not set — restore requires a Postgres database." >&2
  exit 1
fi
if ! command -v psql >/dev/null 2>&1; then
  echo "psql not found. Install postgresql-client first." >&2
  exit 1
fi

psql "$DATABASE_URL" --quiet --file "$IN"
echo "Restore complete. Restart the API server so it rehydrates rooms and matches from the database."
