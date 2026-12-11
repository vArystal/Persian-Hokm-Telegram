#!/usr/bin/env bash
set -Eeuo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
CONTAINER="hokm-migrate-local-$$"
DB_URL="postgresql://hokm_migrate:hokm_migrate@127.0.0.1:55432/hokm_migrate"

command -v docker >/dev/null 2>&1 || { echo "Docker is required for the temporary migration database." >&2; exit 127; }
cleanup() { docker rm -f "$CONTAINER" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker run --rm -d --name "$CONTAINER" -e POSTGRES_USER=hokm_migrate -e POSTGRES_PASSWORD=hokm_migrate -e POSTGRES_DB=hokm_migrate -p 55432:5432 postgres:16-alpine >/dev/null
for _ in $(seq 1 30); do
  docker exec "$CONTAINER" pg_isready -U hokm_migrate -d hokm_migrate >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$CONTAINER" pg_isready -U hokm_migrate -d hokm_migrate >/dev/null

cd "$ROOT"
node artifacts/api-server/build.mjs >/dev/null
DATABASE_URL="$DB_URL" NODE_ENV=development pnpm --filter ./artifacts/api-server run migrate

DATABASE_URL="$DB_URL" node --input-type=module <<'NODE'
import pg from 'pg';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
await pool.query("insert into player_profiles (id, display_name, handle, protected) values ('migration-owner-test', 'migration-owner-test', '@migration-owner-test', true)");
let blocked = false;
try { await pool.query("delete from player_profiles where id = 'migration-owner-test'"); }
catch (error) { blocked = /protected|immutable|cannot delete/i.test(String(error)); }
if (!blocked) throw new Error('Protected-player DELETE trigger did not block the test delete');
await pool.query("update player_profiles set protected = false where id = 'migration-owner-test'").then(() => { throw new Error('Protected-player unprotect trigger did not block the test update'); }).catch((error) => {
  if (!/protected|immutable|cannot update/i.test(String(error))) throw error;
});
console.log('migration-and-protected-trigger: PASS');
await pool.end();
NODE
