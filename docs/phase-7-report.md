# Hokm Arena — Phase 7 Report: Security, Moderation, Testing & Production

**Blueprint: 100% complete.** This phase closed every remaining item:
security/anti-cheat, moderation & reports, admin controls with audit,
monitoring, backup/recovery, deployment hardening, and load testing.

## What was built

### Security & anti-cheat
- **Global rate limiter** (`middlewares/rate-limit.ts`) — sliding-window per
  key; mounted at the router root with a per-IP/player budget of 600 req/min
  (env-tunable via `RATE_LIMIT_GLOBAL_MAX`), returning 429 with a Persian
  message.
- **Strict buckets on sensitive endpoints** — room create 10/min,
  quick-match join 15/min, tournament join 5/min, shop purchase 20/min,
  abuse report 10/min, each per player. Chat keeps its 5-per-10s burst
  limiter on top of the new moderation filter.
- **Ban enforcement** — `banned` persisted on the profile (Postgres integer
  ↔ boolean mapped both ways), `requireAuth` rejects banned players with
  403 before any game logic runs.

### Moderation & reports
- **Chat moderation** (`lib/moderation.ts`) — Persian/English profanity
  lists; severe words reject with 400, milder words are stored masked
  (`احمق → ا●●●`), delivered through the same chat view.
- **Abuse reporting** — `POST /reports` (room/player target, reason enum,
  optional note), duplicate open reports deduplicated with 400; persisted
  to a `reports` table with in-memory fallback + boot hydration.

### Admin controls & audit
- Admin identity via `ADMIN_IDS` env (Telegram id or player id), enforced by
  a `requireAdmin` middleware (403 otherwise).
- `GET /admin/reports`, `POST /admin/reports/:reportId/resolve`,
  `POST /admin/rooms/:roomId/close` (force-close + member notification),
  `POST /admin/players/:playerId/ban|unban` (with notification),
  `POST /admin/players/:playerId/grant` (coins/gems → profile update +
  transactions ledger entry + notification).
- **Audit trail** — every admin action recorded (`audit_logs` table,
  in-memory mirror, 500-entry cap) and listed via `GET /admin/audit`.

### Monitoring & operations
- **Global error handler** — structured logs, error counter, Zod
  validation failures mapped to 400 (duck-typed across zod copies).
- **`GET /health/stats`** — uptime, request/error counters, open rooms,
  online players, RSS/heap memory, load average.
- **Backups** — `scripts/backup-db.sh` (pg_dump plain SQL) and
  `scripts/restore-db.sh` (psql restore); runbook in
  `docs/deploy-free.md`.

### Contract & frontend
- `lib/api-spec/openapi.yaml` extended with the full admin/report surface
  (`ReportId`/`PlayerId` path params); `pnpm --filter @workspace/api-spec
  run codegen` regenerates zod schemas consumed by the routes.
- `render.yaml` gained `DATABASE_URL`, `SESSION_SECRET`, `ADMIN_IDS` env
  entries — the whole game still deploys on free tiers with no credit card.

## Verification

### Smoke suite — **129/129 checks green** (`scripts/smoke-multiplayer.mjs`)

New Phase 7 checks include: severe profanity rejected; mild profanity
masked in chat history; report filed; duplicate deduplicated (400); invalid
reason rejected (400); non-admin blocked from admin endpoints (403); admin
telegram session minted via initData; report review + resolve; currency
grant reflected in profile and ledger; ban locks a player out of auth,
unban restores access; admin force-close removes the room from the lobby;
audit trail lists report/ban/grant/close actions; report spam throttled
(429); health stats served.

### Load test (`scripts/load-test.mjs`)

```
40 virtual players × 5 rounds (guest login, lobby, rooms, create/leave)
  requests: 840 in 0.6s (1421 req/s)
  p50: 20.1ms   p95: 58.6ms   p99: 68.3ms
  transport errors: 0
LOAD TEST PASSED ✅
```

The 429s observed under sustained write bursts are the room-create
limiter working as designed.

### Manual / Mini App
Responsive captures were done in Phases 5–6; the Mini App manual checklist
(now in `docs/deploy-free.md`) covers the final deploy verification pass.

## Files added or changed

- `artifacts/api-server/src/lib/moderation.ts` — profanity filter.
- `artifacts/api-server/src/lib/stats.ts` — request/error counters + snapshot.
- `artifacts/api-server/src/middlewares/rate-limit.ts` — sliding-window limiter.
- `artifacts/api-server/src/middlewares/auth.ts` — `requireAdmin`.
- `artifacts/api-server/src/lib/persistence.ts` — reports/audit persistence,
  banned flag mapping.
- `artifacts/api-server/src/routes/hokm.ts` — moderation hook, Phase 7
  routes (reports, admin, audit, health/stats), strict rate-limit buckets.
- `artifacts/api-server/src/routes/index.ts` — global limiter mount.
- `artifacts/api-server/src/app.ts` — request counter + global error handler.
- `lib/api-spec/openapi.yaml` + `lib/api-zod/src/generated/*` — contract.
- `scripts/load-test.mjs`, `scripts/backup-db.sh`, `scripts/restore-db.sh`.
- `docs/deploy-free.md` — free-tier deploy + ops runbook.
- `render.yaml` — env additions.

**Done when:** smoke suite green including all Phase 7 checks ✅, load test
report produced ✅, repo deploys to a free host without a credit card ✅.

## REM-008 — Dedicated rate limit on admin routes (SEC-003)

`/admin/*` routes now run behind a dedicated `admin.actions` budget (production: 30/min per player; test profile: 300/min). Enforced by a single `router.use("/admin", requireAuth, requireAdmin, limiter)` guard in `routes/hokm.ts` — requireAuth first so the bucket keys on the player id, requireAdmin second so non-admins get the usual opaque 403 without ever touching the budget, and any future route added under `/admin` is covered automatically.
