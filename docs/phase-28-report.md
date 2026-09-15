# Hokm Arena — Phase 28 Report: Final Integration Pass

**Full regression re-run fresh against the code as shipped at commit `2b2e752`
(Phase 27). No code changes were needed — nothing regressed.**

Baseline discipline (same as `docs/phase-7-report.md`): everything below marked
"re-verified" was actually executed again in this pass, against a freshly
recreated local database. Claims sourced from earlier phase runs are labeled
as such.

## 1. Smoke suite — 308/308 PASS (fresh DB)

`bash scripts/run-smoke.sh --fresh-db` — drop/recreate DB, migrations applied,
23/23 tables present, server built and booted clean, full
`smoke-multiplayer` suite:

```
checks passed: 308
checks failed: 0
RESULT: ALL CHECKS PASSED ✅
```

**Why 308 and not Phase 27's 311?** Verified, not a regression — three
check-lines are match-outcome-dependent (random shuffles):

- `auto-deal worked: hand N → N` fires once per hand redeal; this run's first
  match ended faster (fewer hands) than Phase 27's run → 2 fewer lines.
- `ledger has prize entry` only prints when the **host's team** wins the
  staked match; this run the host lost (the smoke prints the prize check
  conditionally — `if (hostWon && prize)`).

Every deterministic invariant re-passed exactly: trump declarations Σ = hands,
Σ handsWon = 2×hands, tricksPlayed = 13×hands, per-suit trump wins, hakem
rotation, collection % (4/201), achievements catalog = 201 = health/stats,
spectator/trump/bid guards, GDPR export/delete + token revocation, wheel,
referral, VIP/pass, partners, Shelem auction, quick phrases, table props.

## 2. Load test — PASS, 0 transport errors (re-verified)

Booted the production build standalone against the local Postgres
(`RATE_LIMIT_PROFILE=production`, bot poller off), then
`LOAD_VUS=40 LOAD_ROUNDS=5 node scripts/load-test.mjs`:

```
requests: 841 in 0.9s (897 req/s)
p50: 38.8ms   p95: 126.8ms   p99: 163.8ms
transport errors: 0
429 throttled: 0
LOAD TEST PASSED ✅
```

Same bar as the Phase 7 baseline: no transport errors, throughput and latency
well inside thresholds — this time with **zero** 429s because the global
limiter budget absorbed the whole run.

## 3. Typecheck & build — PASS (re-verified)

- `pnpm run typecheck` — clean across all packages (exit 0).
- `pnpm run build` (api-server + libs + web) — green. Note: the web package
  requires `PORT` + `BASE_PATH` at build time; without them the build fails on
  a missing-env check, which is expected behavior, not a regression.

## 4. Regressions found & fixed

**None.** The tree at Phase 27 passes the entire regression suite unchanged.
(One stale untracked scratch file at the repo root was deleted; it was never
committed.)

## 5. Feature count — updated against the 200-item audit

The Phase 7 audit (`FEATURE_AUDIT_200_PHASE7.md`) scored the project
**✅ 66 | 🟡 15 | ❌ 119**. Re-auditing the same 200 items against the current
code (every upgrade below re-verified against source or by a smoke assertion
in this pass or the phase run that shipped it):

### ❌ → ✅ (9 items)

| # | Item | Delivered by | Evidence |
|---|---|---|---|
| 1 | Persian color palette | Phase 14 | `index.css` live theme: turquoise `--primary: 176 72% 36%`, saffron `--accent: 41 75% 53%`, lapis-dark mode + girih/khatam patterns (re-verified) |
| 16 | Bilingual UI | Phase 20 | locale toggle + full en catalog, smoke-verified ("fresh profile defaults to fa locale") |
| 52 | Shelem mode | Phase 22 | auction, bids 7–13, contract settlement — smoke + prod verified live |
| 59 | Bot/AI opponents | Phase 16 | voted bot fill, ready bots, auto-start — smoke E2E |
| 60 | AI partner fill-in on disconnect | Phase 17 | offline seats held, auto-played, then bot-replaced — smoke E2E |
| 61 | Reconnect grace period | Phase 17 | `RECONNECT_GRACE_SECONDS` hold window — smoke E2E |
| 81 | Lucky wheel | Phase 19 | daily spin, paid 100 coins in this suite |
| 87 | Referral program | Phase 19 | stable codes, redeem, rewards — smoke-verified |
| 179 | Accessibility | Phase 21 | colorblind suit badges, left-handed mode, reduced-motion — re-verified in App.tsx + smoke switches |

### 🟡 → ✅ (9 items)

| # | Item | Delivered by | Evidence |
|---|---|---|---|
| 7 | Tile-work card backs | Phases 13–15 | equippable + `data-card-back` per seat at the table (re-verified) |
| 14 | Persian numerals | (was already) | `Intl.NumberFormat('fa-IR')` — Persian digits confirmed (re-verified) |
| 74 | Telegram Stars | Phase 24 | real XTR invoices minted in prod (500★ VIP / 250★ pass), successful_payment grants — prod-verified |
| 96 | Card back skins | Phase 13 | buy → equip → persist → 403, snapshot at match start (smoke section 13) |
| 98 | Table themes | Phase 13 | `data-table-skin={equipped?.table}` on the felt (re-verified) |
| 99 | Avatar frames | Phase 13 | `data-frame-skin` on profile + table seats (re-verified) |
| 104 | Koot celebration | Phase 15 | Simorgh-flight effect at koot sweeps, framer-motion wired (re-verified) |
| 125 | Achievements | Phases 18+27 | catalog 50 → **201 definitions**, exact counter invariants in this suite |
| 130 | Detailed stats | Phases 18+27 | hakem/hands/tricks/per-suit-trump counters, exact in this suite |

### Unchanged (honest remainder)

- **#37 illegal-card dimming** stays 🟡 — server legality is smoke-enforced
  every run; frontend dimming of unplayable cards still not independently
  verified.
- **#47 haptics** stays ❌ (re-verified: no vibrate/haptic code). **#83 coin
  packages via Stars** stays 🟡 (starsPrice UI exists, full live payment
  unverified). **#168 SSE vs raw WebSocket** stays 🟡 (SSE by design).
- All ❌ bulk items (3D library, 3p/2p variants, anti-collusion, and the
  unnamed remainder of each section) remain ❌ — nothing in Phases 8–27
  claimed them.

### New total: **✅ 84 | 🟡 6 | ❌ 110** (was ✅ 66 | 🟡 15 | ❌ 119)

That is **84/200 = 42% fully verified** of the original wishlist, up from 33%
at Phase 7 — with all 18 upgraded items backed by code inspection or exact
smoke assertions, not claims.

### Beyond the 200 list (added since, not counted above)

Phases 8–27 also shipped systems the audit's itemization doesn't cover
directly: turn timers with auto-trump/auto-play, Yar fixed-partner
partnerships with ranked team pairing, season pass, VIP subscription,
quick-phrase packs, table props, profile banners, admin analytics, GDPR
export/delete, and the achievements catalog expansion.

## 6. Known issues carried forward (from the 2026-09-15 bug hunt — NOT fixed in this pass)

For honesty, the regression passing does not mean the codebase is bug-free. A
full code review on this exact tree confirmed (fixes intentionally deferred,
none are regressions of this pass):

- **P0** — `saveProfile()`'s conflict-update payload omits `vipUntil`, so VIP
  purchases are not persisted on profile *updates* (insert path works); a
  restart can drop an active VIP subscription for players whose profile row
  predates the purchase.
- **P1** — referral redeem poisons the dedupe cache on a failed validation;
  `startRoomMatch` lacks a status guard (possible double stake debit); shop
  purchase has a check-then-debit window (double-click double-spend); SSE
  cleanup can run twice and evict a fresh subscriber set.
- Plus a batch of P2 hygiene items (GDPR delete not transactional, orphaned
  rooms/clans rows, quickmatch `matchedRooms` leak, rate-limit map growth,
  `access_token` in error logs, tournament fee not ledgered, lazy prize
  settlement, restart dropping mid-break matches, and small frontend nits).

## 7. Done criteria

- Smoke suite green end to end on a fresh DB — **308/308, 0 failures** ✅
- Load test 0 transport errors — **841 reqs, 0 errors, 0 throttles** ✅
- Feature count updated against the 200-item audit — **66→84 ✅, documented
  item by item** ✅
