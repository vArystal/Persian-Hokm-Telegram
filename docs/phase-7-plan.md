# Hokm Arena — Phase 7 Plan: Security, Moderation, Testing & Production

**Blueprint target after this phase: 100%**

Closes the final blueprint list:

## A. Security & anti-cheat
1. **Global rate limiting** — sliding-window limiter middleware (per player,
   default 200 req/min → 429 with Persian message), plus stricter buckets for
   sensitive endpoints (room create, quick-match join, tournament join, shop
   purchases). Chat keeps its dedicated burst limiter.
2. **Ban enforcement** — banned players are rejected at auth (403), their
   sessions revoked; ban flag persisted on the profile.
3. **Server-authoritative engine** — already in place (Phase 1–3); turn
   validation, follow-suit rules, and settlement all server-side.

## B. Moderation & reports
4. **Chat moderation** — Persian/English profanity filter; severe messages
   rejected (400), milder ones stored masked.
5. **Abuse reporting** — `POST /reports` (player or room target, reason enum,
   note); duplicate reports by the same reporter deduplicated with 400.
6. **Admin controls** — `ADMIN_IDS` env (player ids or Telegram ids);
   report review (`GET /admin/reports`, resolve), close room, ban/unban
   player, grant coins/gems.
7. **Audit logs** — every admin action + report resolution recorded
   (`GET /admin/audit`).

## C. Monitoring & operations
8. **Error monitoring** — global error handler with structured logs + error
   counters; `GET /health/stats` (uptime, requests, errors, rooms, players).
9. **Backup & recovery** — `scripts/backup-db.sh` / `scripts/restore-db.sh`
   (pg_dump/pg_restore) + runbook.
10. **Deployment** — Render blueprint (free web service, no card) with Neon
    free Postgres option; `docs/deploy-free.md` runbook.

## D. Testing
11. **Automated gameplay tests** — smoke suite extended with Phase 7 checks
    (rate limit, moderation, reports, admin, bans, audit, health stats).
12. **Load testing** — `scripts/load-test.mjs` (concurrent quick-match
    players, p50/p95/p99 latencies).
13. **Mobile/Mini App testing** — responsive captures (done in Phase 5/6) +
    documented Mini App manual test checklist.

**Done when:** smoke suite green including all Phase 7 checks, load test
report produced, and the repo deploys to a free host without a credit card.
