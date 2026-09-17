# Hokm Arena — حُکم آرنا

**A Persian-first Telegram Mini App for the card game Hokm (حکم): live rooms, stakes, ranked matchmaking, a Shelem auction variant, clans, Yar (fixed-partner) teams, weekly tournaments, a 201-achievement progression system, VIP subscriptions, a seasonal battle pass, and a fully server-authoritative game engine with bot fill and reconnect grace.**

This document is the **complete source of truth and implementation specification** for the project. It is written so that an AI agent or a developer who has never seen the codebase can understand (a) what the product is, (b) exactly how every system is designed to behave, (c) what is already implemented and where, and (d) what remains to be built. Nothing in this document is aspirational fluff: every "implemented" claim is backed by the smoke suite, load test, Playwright DOM probes, or phase reports referenced in §23.

- **Live deployment:** https://hokm-arena-production.up.railway.app (Railway, auto-deploys on push to `main`, Postgres on Neon)
- **Current state (as of Phase 29, 2026-09-15):** full smoke suite **308/308 on a fresh database**, typecheck clean, load test 897 req/s at p95 127 ms with 0 transport errors, ~42% of the 200-item wishlist fully implemented and verified (up from 33% at Phase 7), the rest honestly tracked.

---

## 0. How to use this document

| If you want to… | Read |
|---|---|
| Understand the product and its rules | §1–§4 |
| Understand the codebase structure | §5 |
| Understand the data model / API / realtime | §6–§8 |
| Understand a subsystem (economy, achievements, partners…) | §9–§14 |
| Rebuild or restyle the web client | §15 |
| Run it locally / deploy / test | §16–§19 |
| See the full 200-feature catalog and its status | §20–§21 |
| Know the honest gaps and gotchas | §22, §24 |

Conventions used throughout:
- **[IMPLEMENTED]** — exists in code, verified by tests/probes.
- **[PARTIAL]** — exists but incomplete or not fully wired.
- **[PLANNED]** — defined in the wishlist, not yet built. See §20 for the naming caveat on wishlist items.
- Persian terms are given with English glosses. The product itself is **RTL-first, Persian-default, with a runtime fa/en locale toggle**.

---

## 1. Vision & Purpose

Hokm (حکم, "command/decree") is the most popular four-player partnership card game in Iran — played at every family gathering and teahouse across the country. It is a trick-taking game: one player (the **Hakem / حاکم**, "ruler") declares the trump suit (**hokm**), and two teams of two race to win the majority of hands in a match.

The vision of this project is **a premium, culturally-authentic online Hokm experience for Persian speakers**, delivered where Persian players actually are — inside Telegram as a Mini App — rather than as a generic Western card-game clone with Persian text pasted on.

The design pillars, in priority order:

1. **Server-authoritative correctness.** The game must never be cheatable. All card logic, hands, legality, settlement, and economy run on the server; the client is a dumb renderer. Opponent hands are never sent to the client.
2. **Iranian visual identity, done for real.** Not emoji and stock gradients: a Persian night-garden palette (lapis night blue, saffron gold, turquoise, cream felt), Vazirmatn body + Lalezar display typography, Persian numerals, full RTL, suit names Del/Pik/Khesht/Gishniz (دل، پیک، خشت، گیشنیز), rarity names (عادی/کمیاب/حماسی/افسانه‌ای), and Iranian cultural motifs (Sheikh Lotfollah dome tile-work, Kashan carpets, Eslimi ornament, the Simorgh bird) for cosmetics naming.
3. **A real competitive ladder with real stakes.** Ranked ratings, stake tables with escrowed entry fees, weekly tournaments, Yar fixed-partner ratings — with all the anti-double-spend, anti-duplication, and race-condition hardening that a real economy requires (even though the only hard currency is Telegram Stars, everything must be audit-grade correct).
4. **Respect for the player's device and attention.** Turn timers keep games moving; bot fill and reconnect grace mean a match never dies because one player left; accessibility (colorblind mode, left-handed layout, reduced-motion, sound toggle) is a shipped feature, not an afterthought.
5. **Honest engineering.** Every phase ends with a verification report that re-checks claims against the running system. Unverified things are marked unverified. Nothing is declared done because it looks done.

**Why a Telegram Mini App and not a standalone website?** Persian players live in Telegram. The Mini App gives free distribution, instant auth (`initData`), the Stars payment rail (XTR), and social sharing — without a separate signup flow. A guest-auth fallback exists for development and for web browsers outside Telegram.

---

## 2. Product Overview

Hokm Arena is a monorepo containing two deployable artifacts and four supporting libraries:

| Package | Purpose |
|---|---|
| `artifacts/api-server` | Express 5 + TypeScript API: game engine, rooms/matchmaking, economy, progression, social, admin, Telegram bot, SSE realtime |
| `artifacts/hokm-arena` | React 19 + Vite web client: lobby, room browser, table, profile, rankings, shop, admin — RTL-first, fa/en |
| `lib/api-spec` | OpenAPI 3 spec — the **single source of truth** for the HTTP contract |
| `lib/api-zod` | Orval codegen output: Zod schemas for the whole API surface (never hand-edit `dist/generated`) |
| `lib/api-client-react` | Orval codegen output: React Query hooks for the web client |
| `lib/db` | Drizzle ORM schema, migrations, and generated table types |

The API server is a single Node process (CJS bundle via esbuild) that hosts the API, serves the built web client statically, runs SSE streams, an optional Telegram polling bot, background timers (turn timers, sweeps), and Drizzle migrations at boot.

**Both Postgres and in-memory modes are first-class.** If `DATABASE_URL` is absent the server runs entirely in memory (fine for tests; fatal in prod if unintended — the server logs a FATAL line; the smoke harness always sets an explicit `DATABASE_URL`).

### Screens (web client routes)

- `/` — **Home**: profile summary (name, avatar+frame, level/rank title, coins/stars/gems), daily reward strip, lucky wheel card, season-pass card, daily missions, quick-match button, room browser, rankings preview.
- `/room/:id` — **Room lobby**: seat assignments, ready toggles, bot-fill proposal banner + vote, stake display, invite code sharing, settings (mode: classic/Shelem, stake, ranked/unranked).
- `/table/:id` — **Table** (the core screen — see §15.3): felt with 4 seats, team scores with animated counters and 7-slot pip tallies, hakem crown chips, trick zone, fanned hand, trump chooser / Shelem auction panel, quick-phrase chips, table chat, turn countdown, result banners, rematch flow.
- `/profile` — **Profile**: stats, achievement progress, collection %, cosmetics inventory + equip slots, Yar partner card, referral card, privacy/GDPR card, settings (locale, accessibility, SFX).
- `/rankings` — **Rankings**: player ladder, top Yar partnerships, tournament standings.
- `/shop` — **Shop**: catalog with rarity/currency pricing, VIP-only items, purchase flow.
- `/admin` — **Admin panel** (admin-role only): bans, grants, tournament control, audit log, analytics.

---

## 3. Glossary (game & product terms)

| Term | Meaning |
|---|---|
| حکم Hokm | The trump suit declared by the Hakem; also the name of the game |
| حاکم Hakem | The player who declares trump for a hand |
| دست (dast) | A "hand": deal → trump declaration → 13 tricks |
| کوت Koot | Hokm slang for a dominant win/sweep moment — used for celebration effects |
| دل Del (♥), پیک Pik (♠), خشت Khesht (♦), گیشنیز Gishniz (♣) | The four suits — these Persian keys are the wire format and the DB keys |
| شلم Shelem | Auction-bidding Hokm variant (contract-must-take-bid rules — §4.3) |
| یار Yar | "Partner/companion" — the fixed-partner system (§12.1) |
| تازه‌وارد … شاهنشاه | Rank titles from "newcomer" (level 1) to "Shahanshah" (level 40) |
| عادی / کمیاب / حماسی / افسانه‌ای | Rarity tiers: common / rare / epic / legendary |
| XTR | Telegram Stars — the only hard (paid) currency |
| felt | The visual table surface the cards land on |

---

## 4. Gameplay Specification (exact rules as implemented)

### 4.1 Core Hokm [IMPLEMENTED — `artifacts/api-server/src/game/matches.ts`]

- **52-card deck**, shuffled server-side. 4 players in fixed seat order 0–3, teams = seats {0,2} (blue) vs {1,3} (red). Partners always sit opposite.
- **Each hand (دست):** deal 13 cards to each player. The first hand's Hakem is decided by the server; afterwards the Hakem **always rotates to the next seat on the winning team, and the same seat is never Hakem twice consecutively** (engine-enforced; this is why "same-seat hakem streak" achievements intentionally don't exist).
- **Trump declaration:** the Hakem picks one of 4 suits (`POST /tables/:id/trump`). Persian suit keys (`دل/پیک/خشت/گیشنیز`) are the wire format and the DB keys. Only the Hakem may declare (403 otherwise). If the Hakem's timer expires, trump is **auto-picked by the server**.
- **Trick play:** 13 tricks per hand. The leader of each trick plays any card; afterwards players must **follow suit if able** (server-enforced; violations are 400s). Trick winner = highest trump played, else highest card of the led suit. Trick winner leads next.
- **Hand settlement:** a team that takes **7 of the 13 tricks wins the hand**. Hands re-deal until one team wins **`HANDS_TO_WIN` hands (default 7)** — that team wins the match. `handsToWin` is exposed via `GET /api/health/stats` and the smoke suite adapts assertions to it (test runs use 3 to keep the suite ~4 minutes).
- **Turn timers [IMPLEMENTED — `game/timers.ts`, Phase 9]:** every turn has `TURN_TIMEOUT_MS`. Timeout ⇒ auto-play a legal card for the AFK player; Hakem timeout during trump phase ⇒ auto-trump. Timers are cleaned up on game end, force-close, and room-empty. All timer paths are covered by `scripts/test-timers.mjs`.
- **Server-authoritative legality:** the server is the only place legality is computed. The client *additionally* dims illegal cards as a UI affordance (§15.3) but that is never trusted.

### 4.2 Scoring, settlement & progression hooks [IMPLEMENTED]

At hand end (`settleHand`): hands-won counters, hakem-win counters, trump-declaration counters and per-suit trump-hand-win metrics (`trumpHandWins` jsonb with Persian suit keys), trick counts (13/hand invariant), achievement evaluation runs **at hand end too** (not just match end).

At match end (`settleMatch`): coins/XP payout, ranked rating delta (verified live: 1000→1027 on a win), streak counters, daily missions, weekly quests, season-pass points (**10/hand, +100 win, +30 loss; bots excluded**), match history + full replay log, friends notifications, partnership W-L ticks, tournament standings, VIP effects. Settlement is idempotent (timer token guards + try/catch — double settlement was audited and is impossible).

### 4.3 Shelem (شلم) auction variant [IMPLEMENTED — Phase 21, `game/shelem.ts`]

- Chosen at room creation (`mode: 'shelem'` alongside `classic`).
- **Auction:** opens left of the dealer. Players bid **7–13** (the number of tricks the contract team undertakes to take); each bid must beat the current highest; passing is allowed. **All-pass re-deal:** if everyone passes, hands are re-dealt **without consuming the hand** and the auction restarts (state fully reset — audited as safe, no leaked trick/trump state).
- **Contract:** the bidding team must take **at least the bid count across all 13 tricks of the whole hand**; otherwise the defending team wins the hand outright.
- API: `POST /tables/:id/bid` (spectator gets 403 *before* the turn check; out-of-turn bidder gets 400). `viewFor` exposes `bidding` state explicitly (it does **not** spread the whole `MatchState`).
- Web: auction panel with 7..13/pass buttons, current-bid chip, waiting state, contract banner, fa/en strings.

### 4.4 Bots & abandonment handling [IMPLEMENTED — Phases 16/17, `game/bot.ts`]

- **Bot fill by unanimous vote:** stale unfull rooms get a `botFill` proposal after `BOT_FILL_WAIT_SECONDS`; every present member votes (`POST /rooms/:id/bot-fill/vote`); on unanimity the seat is filled by a **ready bot** and the match auto-starts. Declining puts the room on a cooldown. Timing is exposed via `/health/stats` so the test harness can calibrate.
- **Reconnect grace (unranked):** offline seats are **held and auto-played** for `RECONNECT_GRACE_SECONDS`; after grace they are replaced by bots.
- **Bots are excluded from season-pass points** and from leaderboard eligibility. Bot accounts are server-managed.
- **Quick match:** `POST /quick-match/join` auto-seats into a waiting pool and auto-starts at 4. In **ranked** quick-match, Yar partners (§12.1) are seated at 0+2 (blue) so real pairs share a team; remaining seats fill with others/bots.

### 4.5 Rooms lifecycle [IMPLEMENTED]

`create → join (code/invite) → ready (per-seat) → start (status claim, stake debit, cosmetic snapshot) → play (hands) → finished → swept (collect) → rematch`.

- **Stake tables [IMPLEMENTED]:** a `stake` coin amount at room create; joining debits and escrows the entry fee (smoke-verified: "شرط ورود به بازی · -50"); winners are paid at settlement. Stakeless casual rooms are also supported.
- **Cosmetic snapshot semantics:** at `start`, each seat's equipped cosmetics (card back, table skin, avatar frame, table prop, phrase pack) are **snapshotted into the match** — later equip changes do not affect an ongoing match. The smoke suite must therefore buy+equip *before* room start or the seat's `quickPhrases` stays empty.
- **Double-start protection [IMPLEMENTED, hardened]:** `startRoomMatch` claims room status synchronously, so a second `/start` or a concurrent bot-fill auto-start can never double-debit stakes.
- **Idle sweep [IMPLEMENTED]:** a sweeper collects finished rooms nobody is watching, stale waiting rooms, and stale matched-room quickmatch leaks.
- **Rematch:** a finished table offers rematch (same room, fresh match, re-snapshot).

---

## 5. Architecture

```
Persian-Hokm-Telegram/
├── artifacts/
│   ├── api-server/            # Express 5 API + game engine (TS → esbuild CJS bundle)
│   │   └── src/
│   │       ├── index.ts        # boot: env, logger, migrate, express app, static web, bot
│   │       ├── app.ts          # route mounting, middlewares
│   │       ├── auth/           # Telegram initData HMAC verify; guest JWT tokens
│   │       ├── game/           # matches.ts (engine), shelem.ts, bot.ts, quickmatch.ts, timers.ts
│   │       ├── routes/         # hokm.ts (ALL domain routes), health.ts
│   │       ├── lib/            # see §5.2
│   │       ├── middlewares/    # rate-limit.ts (sliding window), auth guard, admin guard
│   │       ├── presence.ts     # SSE/auth/heartbeat-driven online state
│   │       ├── realtime.ts     # SSE event streams per table (see §8)
│   │       └── telegram/       # optional polling bot (TELEGRAM_BOT_TOKEN; TELEGRAM_BOT_MODE=off disables)
│   ├── hokm-arena/            # React 19 + Vite + Tailwind web client (§15)
│   └── mockup-sandbox/         # early design mockups (reference only)
├── lib/
│   ├── api-spec/openapi.yaml   # THE API CONTRACT — edit here, then codegen
│   ├── api-zod/                # generated: zod schemas (never hand-edit dist/generated)
│   ├── api-client-react/       # generated: React Query hooks
│   └── db/                     # drizzle schema + migrations 0001–0009 (no build script;
│                              #   `pnpm run typecheck:libs` regenerates lib/db/dist)
├── scripts/
│   ├── run-smoke.sh            # one-command local smoke (--fresh-db) — §19
│   ├── smoke-multiplayer.mjs   # 308-check e2e suite (§19)
│   ├── smoke-admin.mjs         # admin suite (needs Telegram config on BOTH sides)
│   ├── test-timers.mjs         # turn-timer reliability suite
│   ├── load-test.mjs           # concurrent load benchmark (429s reported as expected)
│   ├── run-test-suite.sh       # harness: smoke + timers + admin selection
│   ├── verify-db.mjs           # DB/schema sanity
│   └── backup-db.sh / restore-db.sh
└── docs/                       # phase reports 3–12, 24–26, 28–29; deploy.md (canonical); hardening doc
```

### 5.1 Request/data flow

```
Telegram Mini App (web client) ──HTTPS + Bearer token──▶ Express API
        ▲                                  │
        │ SSE /events (table snapshots)    ├── game engine (authoritative)
        └──────────────────────────────────┤    ▲
                                           │    │ snapshots / commands
                                     Drizzle ORM ──▶ PostgreSQL (Neon in prod)
```

Every table mutation produces a **full authoritative snapshot** broadcast to the affected players over SSE; the client never computes game state — it renders `viewFor(...)` output (which hides other hands and spectator-private info).

### 5.2 Domain libraries (`src/lib/`)

| Module | Responsibility |
|---|---|
| `persistence.ts` | Rooms/matches/profiles/clans/friends upserts & hydration; profile save incl. `vipUntil` (hardened); defensive room snapshot for restored pre-Phase-16/17 matches |
| `economy.ts` | Coins/stars/gems ledger, seasons, weekly missions, clans state machines, tournaments, shop purchase (in-process `purchaseInFlight` lock against double-spend), stake escrow |
| `progression.ts` | XP/level/rank titles (`levelTitleFor`), **201-achievement catalog** (§11), achievement evaluation, per-suit trump metrics |
| `seasonpass.ts` | ISO-week seasons (`season-2026-W38` naming), 18-tier free+premium battle pass, points accrual (bots excluded), claim validation (premium 403 fires before the points-400 check) |
| `partners.ts` | Yar system: invite/accept/decline/dissolve, loyalty rules, per-pair W-L ticked once per ranked match, pair rating +12/−8 floor 0 (§12.1) |
| `quickphrases.ts` | Quick-phrase packs; `quickPhrasesFor` + `resolveQuickPhrase("packId:index")` |
| `moderation.ts` | Persian/English profanity filter — reject severe, mask mild |
| `analytics.ts` | Tehran-day DAU, matches/day, avg session (admin-only endpoint) |
| `gdpr.ts` | `exportPlayerData` (all tables) and transactional `deletePlayerData` (token revocation + audit) |
| `clans.ts` | Clan create/join/leave/roster |
| `stats.ts` | Profile stats aggregation (hakem breakdowns, streaks, trump metrics) |
| `logger.ts` | pino structured logging (`[boot]` banner, request logs) |

### 5.3 Build & toolchain

- pnpm workspaces, Node 24, TypeScript 5.9 strict.
- API: **esbuild → single CJS bundle** `artifacts/api-server/dist/index.mjs`. Migrations auto-run at boot (Drizzle).
- Web: **Vite** build; the web build requires `PORT` and `BASE_PATH` env at build time (prod Dockerfile builds with `BASE_PATH=/`; local screenshot builds use `PORT=8080 BASE_PATH=/`). The API serves the web dist statically at the root.
- API contract: edit `lib/api-spec/openapi.yaml` → `pnpm --filter @workspace/api-spec run codegen` regenerates zod schemas + react hooks. **Never hand-edit `lib/api-zod/dist/generated`** (Phase 24 lesson: regen wiped hand-patches; use canonical names like `AcceptPartnerInvitationParams`).
- Validation: `zod/v4` + `drizzle-zod`.

---

## 6. Data Model (23 tables, migrations 0001–0009)

Auto-migrated at boot. `EXPECTED_TABLES = 23` is asserted by the smoke suite ("23/23 tables present"). Highlights (user-facing keys are Persian, e.g. suit keys):

| Table (migration) | Purpose |
|---|---|
| `players` (0001) | identity (Telegram id or guest), name/avatar, locale (fa\|en, 0005), coins/stars/gems/xp/level, rating, streaks, referral_code (0004), 15 achievement counters + partner_hand_wins jsonb (0003), vip_until (0007), equipped cosmetic slots |
| `game_rooms` + room members | rooms + per-seat member rows (status, ready, seat index, cosmetic snapshots) |
| `matches` + play log | authoritative match snapshots, **full replay log** (e.g. "540 logged plays" in smoke), hand/trick/turn state, hakem, trump, Shelem bidding state |
| `ledger_entries` | append-only economy transactions (stakes, rewards, purchases, prize entries) |
| `daily_rewards`, `wheel_spins` (0004) | daily login bonus (7-day escalating), lucky wheel history |
| `referrals` (0004) | referral codes + redemption |
| `seasons` / missions / quests | season rows (ISO-week), daily missions, weekly quests |
| `season_pass_progress` + `claims` (0007) | battle-pass tier progress & claim ledger |
| `vip_purchases` (0007) | Stars subscription history |
| `player_partnerships` (0006) | Yar partner pairs + W-L + pair rating |
| `friends` | friends list |
| `clans` + clan members | clans/guilds |
| `tournaments` + entries | weekly tournaments, entry fees, standings |
| `shop_items` + inventory (0008) | catalog + owned cosmetics; equipped slots incl. equippedTableProp/PhrasePack/Banner |
| `achievements` (0009) | 4 int counters + `trump_declarations` / `trump_hand_wins` jsonb (Persian suit keys) |
| `abuse_reports` | report & block queue |
| `audit_entries` | admin/economy audit log |
| `notifications` | in-app notifications |

**Schema discipline:** the Drizzle schema and the migration set are kept 1:1 (audited: 23 tables, 197 columns, zero drift). Column additions ship as numbered migrations; `lib/db` types regenerate via `pnpm run typecheck:libs`.

---

## 7. API Reference (contract: `lib/api-spec/openapi.yaml`)

All routes are prefixed `/api`. Auth = `Authorization: Bearer <jwt>` (Telegram-verified or guest). All bodies validated with generated Zod schemas. Representative surface (the OpenAPI file is the canonical list):

**Health** — `GET /healthz`; `GET /health/stats` (uptime, `handsToWin`, rate-limit profile, turn timeout, bot timing, achievements count = 201).

**Auth/profile** — `POST /auth/telegram` (initData HMAC accept + tamper-reject); `POST /auth/guest` (dev/web); `GET /auth/me`; `GET/PATCH /profile` (incl. `locale`); `GET /profile/inventory`; `GET /profile/export` (GDPR); `DELETE /profile/delete` (GDPR); `GET /profile/referral`; `POST /profile/referral/redeem`.

**Rooms/matchmaking** — `GET/POST /rooms`; `POST /rooms/:id/join|ready|start|invite|bot-fill/vote|leave`; `POST /quick-match/join`; room options: `mode: classic|shelem`, `stake`, `ranked` flag.

**Table play** — `GET /tables/:id/state` (viewer-filtered `viewFor`); `POST /tables/:id/play|trump|bid|chat|rematch`; `GET /tables/:id/events` (SSE); `POST /tables/:id/chat` accepts `{text}` (profanity-filtered, rate-limited) **or** `{phraseId}` (validated against the sender's seat snapshot — foreign pack/bad index/no pack ⇒ 400; bypasses profanity, rate limit still applies).

**Economy/shop** — `GET /shop`; `POST /shop/items/:itemId/purchase` (body `{currency}` — note: **not** `/shop/purchase`); `POST /vip/subscribe` (XTR 500/30d); `POST /season-pass/premium/purchase` (XTR 250); `GET/POST /rewards/wheel`; `GET /rewards/daily` (idempotent claim); ledger history.

**Progression/social** — `GET /rankings` (+ `/rankings/partners`, top 12); `GET/POST /partners/invitations` (rate limit 10/min), accept/decline; `DELETE /partners`; clans CRUD; friends; abuse reports.

**Tournaments** — weekly tournament create/join/standings (entry fee debited, prize-entry ledger).

**Admin (role-gated)** — ban/unban, coin/item grants, vip-grant, pass-premium-grant, tournament control, report resolution, `GET /admin/analytics` (DAU/matches/sessions), audit log.

**Telegram payments** — `successful_payment` handled with server-minted payloads; real invoice links minted for Stars products; the bot's `/profile` shows an honest "not logged in" outside Telegram (no fake stats).

---

## 8. Realtime Protocol (SSE)

The project deliberately uses **SSE event streams, not raw WebSockets** — functionally real-time, simpler to operate behind Railway, and audited as a satisfied-by-design wishlist item (168).

- Per-table stream `GET /tables/:id/events`; the server pushes **complete authoritative snapshots** (not deltas) on every state change; the client replaces state wholesale.
- `viewFor(viewer)` renders each snapshot per recipient: hides other players' hands, applies spectator restrictions, exposes the viewer's own quick-phrase pack, and per-seat cosmetic snapshots.
- **Presence is SSE/auth/heartbeat-driven:** silent HTTP clients look abandoned — the smoke harness must heartbeat guests or the presence TTL / bot-replace logic eats them (`PRESENCE_TTL_MS`).
- **Hardened cleanup:** SSE client removal is idempotent and identity-checked (Phase 29 hardening) — a double cleanup can never delete a *new* subscriber set and kill broadcasts.

---

## 9. Game Engine Internals

`game/matches.ts` is the authoritative core (state in memory per match, snapshotted to Postgres):

- Match state machine: `waiting → bidding (Shelem) / trump → playing hands → finished`, with per-turn current player, led suit, visible partial trick, last-played card, hakem, trump.
- **Auto-trump and auto-play on timeout** — deterministic legal choices made by the timer service.
- **Bot turns** run on `BOT_MOVE_DELAY_MS` through the same legality path as humans.
- Hakem rotation: next seat on the winning team, step-checked (the "same-seat twice" hazard was audited and does not exist).
- Shelem auction state and all-pass re-deal live in `shelem.ts` with a complete reset before the new auction.
- Every mutation funnels through snapshot-broadcast so all four seats (and spectators) converge.
- Invariants audited and proven: double hand-settlement impossible (timer token guard + try/catch); spectator cannot play/bid/declare trump (engine-level seat checks); chat reads the live match ref (no stale-snapshot overwrite); trick-card placement offsets are intentional fan-out toward each card's owner.

---

## 10. Economy & Monetization [IMPLEMENTED]

**Currencies:**
- **Coins (سکه)** — soft currency. Earned: match payouts, daily login bonus (7-day escalating array, idempotent), wheel prizes, missions/quests, achievements, admin grants. Spent: stakes, shop cosmetics.
- **Stars (XTR)** — hard currency via Telegram Stars **only**. Products: VIP subscription (500 XTR / 30 days), Season Pass Premium (250 XTR), VIP-only shop items. Payments run through real Telegram invoice links (minted server-side; smoke-verified against live Telegram in prod). `successful_payment` is verified from a server-minted payload — clients cannot fake a purchase.
- **Gems (الماس)** — third currency; some shop items are gem-priced.

**Mechanics:**
- **Stake escrow** — entry fee debited at join, held, paid to winners at settlement. Double-start and double-debit are structurally impossible (synchronous room-status claim).
- **Shop purchase hardening [Phase 29 hardening]** — an in-process `purchaseInFlight` lock per profile closes the double-click double-spend window (verified live: two parallel purchases → one 200, one 400). Idempotency keys dedupe retries.
- **Ledger** — append-only transaction history for every balance change, surfaced in-app and auditable.
- **Lucky wheel [Phase 19]** — one free spin per day (VIP gets 2×), prize table, streak history in `wheel_spins`.
- **Referral program [Phase 19]** — every player has a `referral_code`; redeeming a code grants both parties rewards. **Poison fix:** a failed validation (e.g. typo'd code) no longer leaves a cached draft that permanently blocks the referrer's own redemption.
- **VIP subscription [Phase 24]** — 500 XTR/30 days via `POST /vip/subscribe`; sets `players.vip_until` (now correctly persisted on profile upsert — a P0 hardening fix). VIP effects: wheel 2×, VIP-only shop items (hidden from catalog + 403 if bought), admin `vip-grant`.
- **Season pass [Phase 24]** — see §11.
- **Admin grants** — coins/items/XTR grants fully audit-logged.
- **Tournament economy** — entry fee debited into a prize pool with a prize-entry ledger; weekly standings pay out.

**Not yet built (honest):** coin-package purchases are wired for Stars invoicing but were not end-to-end verified with a live Telegram payment (wishlist 83 🟡); no gifting/trading economy; anti-farm/anti-collusion heuristics (169–170) are not implemented — the audit-grade ledger and bot-exclusion rules are the current trust baseline.

---

## 11. Progression: XP, Levels, Achievements, Seasons [IMPLEMENTED]

**XP & levels:** XP per hand/match (smoke shows per-hand deltas); level curve drives **rank titles** `levelTitleFor()`: تازه‌وارد (newcomer) → … → شاهنشاه (Shahanshah) at level 40.

**Achievements — 201 definitions [Phase 27, `lib/progression.ts`]:**
- Structure: **50 base** achievements + **30 tier families** (each family expands into tiered achievements with generated fa-numeral titles, e.g. hakem-10, hands-50; rewards scale `min(5000, base × (tier index + 1))`) + **4 suits × 3 trump-declaration tiers** (`trump-{suit}-{5,25,100}`) + **4 suits × 3 trump-hand-win tiers** + **4 Tehran-season defs** (season detection uses `Intl` with Asia/Tehran month, not Gregorian).
- Migration 0009 added the backing columns: 4 int counters + `trump_declarations` + `trump_hand_wins` jsonb with **Persian suit keys**.
- Evaluation hooks: hand end (via `settleHand` → handsWon / hakemWins / trumpHandWins / tricksPlayed += 13) and match end; chat counts quickPhrasesSent; async trump route counts declarations.
- Boot-time duplicate-id guard throws if the catalog ever has colliding ids.
- Profile response is **async** for `achievementStats` (unlocked/total/percent) — all 5 call sites await it; `health/stats.achievementsCount` = 201 is asserted by smoke.
- Progress clamps at target — exact-counter assertions in tests must use unclamped tiers (gotcha §24).
- Web: profile shows unlocked/total/percent and the collection line (e.g. "4/201 = ۲٪").

**Daily missions & weekly quests:** daily missions (claim flow, idempotent; smoke tracks e.g. tricks-30: 30/30, match-1: 1/1, win-hands-2: 2/2) and calendar-week-aligned weekly quests.

**Season pass [Phase 24, `lib/seasonpass.ts`]:** ISO-week seasons (`season-2026-W38` naming), **18 tiers with free + premium tracks**. Points: 10/hand, +100 match win, +30 match loss, **bots excluded**. Premium track purchase: 250 XTR (`POST /season-pass/premium/purchase`, admin `pass-premium-grant`). Claim validation: premium-item claim returns 403 **before** the points-400 check.

**Match history & replay:** every play is logged server-side (smoke-verified "540 logged plays"); matches land in history with full replay data. Live replay *playback UI* is partial — the log is complete, the theater is not (see §22).

**Leaderboards:** ranked player ladder; top-12 Yar partnership board; weekly tournament standings.

---

## 12. Social Systems

### 12.1 Yar (یار) fixed-partner system [Phase 23, IMPLEMENTED]

- `player_partnerships` table (migration 0006). Invite → accept/decline (rate limit 10/min) → dissolve; loyalty rules prevent rapid partner-hopping abuse.
- Partnerships tick **W-L once per ranked match** and carry a **pair rating: +12 win / −8 loss, floor 0**.
- Ranked quick-match seats partners at 0+2 (blue) so real pairs always share a team.
- Web: PartnerCard on Profile; top partnerships on Rankings.
- Accept-race audited and safe (no double-partner corruption).

### 12.2 Chat, quick phrases, moderation [IMPLEMENTED]

- **Table chat** (`POST /tables/:id/chat`, `{text}`) — rate-limited; **profanity filter** (`lib/moderation.ts`): severe words rejected (400), mild words masked.
- **Quick phrases [Phase 26]** — players equip a **phrase pack** (shop item); at the table, chips above chat send `POST /tables/:id/chat` with `{phraseId: "packId:index"}`. The phrase is **validated against the sender's seat snapshot** (foreign pack / bad index / no pack ⇒ 400), **bypasses the profanity filter**, and the normal chat rate limit applies. Viewers see chips from *their own* equipped pack. Pack contents are snapshot-at-start cosmetics (§4.5).
- **Reports & blocks** — abuse reports with admin resolve flow; block lists.

### 12.3 Friends, clans, presence

- **Friends list** (smoke-tested add/notify flows at match end).
- **Clans** — create/join/leave/roster with member caps.
- **Presence** — online status driven by SSE/auth/heartbeats (`PRESENCE_TTL_MS`); disconnect handling feeds bot-fill/reconnect-grace.

---

## 13. Shop & Cosmetics [IMPLEMENTED — Phases 8/26/29]

**Catalog & inventory:** `shop_items` with `rarity` (عادی/کمیاب/حماسی/افسانه‌ای — used consistently across UI + copy), per-item pricing in coins / gems / Stars. Owned items in inventory; equip via `POST`/`PATCH` on profile equip slots.

**Equip slots (migration 0008):** card back, table skin, avatar frame, **table prop**, **phrase pack**, **profile banner** — six slots.

**Cosmetic types and what they actually do (wired into gameplay — the Phase-8 gap is closed):**
- **Card back skins** — render on the felt for other players' cards (e.g. Sheikh Lotfollah dome tile-work, khatam patterns).
- **Table skins** — full felt/palette theme (e.g. Kashan carpet, Eslimi, Persian night, Simorgh) selected at room create or via equipped default.
- **Avatar frames** — rendered on seat avatars everywhere.
- **Table props [Phase 26]** — a small decorative chip on the felt (qalyan چای قلیون / chai / nuts / …) telling the room "this table has style".
- **Quick-phrase packs [Phase 26]** — table chat chips (§12.2).
- **Profile banners [Phase 26]** — strip behind the profile hero.
- **Celebration effects** — Simorgh-flight Koot celebration item exists and is sold; the animation renders as a CSS effect (wishlist 104 🟡 — a full framer-motion Simorgh flight is a deferred polish item).
- **VIP-only items** — hidden from the catalog for non-VIP and 403 on purchase attempts.

**Purchase flow:** `POST /shop/items/:itemId/purchase` with `{currency}`; server checks ownership first, locks `purchaseInFlight`, debits, writes the item + ledger entry. All 200+ catalog items are seed data (`shop_items` seeds; smoke asserts collection % math exactly, e.g. 4/201 = ۲٪).

---

## 14. Admin, Analytics, Trust & Privacy [IMPLEMENTED]

**Admin panel & API (role-gated, smoke-tested):** ban/unban (blocks play), coin/item/XTR grants, vip-grant + pass-premium-grant, tournament control, report resolution, audit log with full history.

**Analytics [Phase 25]:** `GET /api/admin/analytics` — Tehran-day DAU (timezone +03:30 handled since forever — audited), matches/day, avg session length.

**GDPR [Phase 25]:** `GET /api/profile/export` (full JSON export of all player-linked tables — **co-player names are excluded** after the P2 fix) and `DELETE /api/profile/delete` (transactional delete across tables, token revocation, `profile.delete` audit entry). Web: PrivacyCard with blob download + destructive confirm modal.

**Trust baseline:**
- Server-authoritative engine (opponent hands never leave the server — smoke-verified).
- Telegram `initData` HMAC verification with tamper rejection.
- Sliding-window rate limiting: **global + per-endpoint buckets** with **profiles** (`production` vs `test` — test relaxes happy-path budgets but deliberately keeps `reports.create` at production limits so the 429 check still fires). Active profile exposed via `/health/stats`. Verified live (trips and recovers correctly).
- Audit-grade append-only ledger for all economy movement.
- Access control: member-only room endpoints, spectator 403-before-turn-check ordering (Phase 21 lesson), admin-guarded admin routes.
- **Honest gaps:** no anti-collusion / anti-farm heuristics yet (wishlist 169–170); error logs no longer print access tokens (P2 fixed); GDPR delete is transactional (P2 fixed); waiting-room sweep fixed.

---

## 15. Web Client & UI/UX Specification (`artifacts/hokm-arena`)

### 15.1 Design system (CSS custom properties — `src/index.css`)

**Persian night-garden palette** (the Phase-14/29 token system; all UI colors reference tokens — no hardcoded hexes in components):

- Background: lapis night blue → deep ink gradients; surfaces `--card` / `--sidebar` with warm cream text (`--foreground`, `--muted-foreground`).
- `--primary` — turquoise (lapis-turquoise Persian blue) for team A / main actions.
- `--accent` — **saffron gold**, deliberately scarce: currency icons, rarity chips, eyebrows, the single CTA per screen, hakem crown.
- Suits (Phase 29): `--suit-red: hsl(353 62% 46%)` (rose-red), `--suit-black: hsl(222 34% 27%)` (ink-navy) — cards never use pure red/black.
- Elevation: `.elev-1/2/3` — lapis-tinted drop shadows with a top-edge inner highlight (colors carry the light; borders stay minimal).
- Felt tokens: `--felt-*` per table skin; `.felt-vignette` + `.felt-landing` (breathing landing zone where tricks collect).

**Typography (Phase 29):** body **Vazirmatn**; display **Lalezar** (a Persian-native display face — the earlier Yeseva One was Latin-only and fell back on every Persian headline, which is why the UI read flat). Utilities `.t-label/.t-body/.t-title/.t-hero/.t-display/.t-giant` (12/14/16/20/28/40/64) and `.t-num` (display face + `tabular-nums` so ticking scores don't jitter). **All numbers render via `Intl.NumberFormat('fa-IR')` — Persian digits everywhere.**

**Motion (Phase 29 rules):**
- One entrance style everywhere: `.reveal-*` at **0.22s** fade+rise (screen, list items, cards deal with 45 ms stagger).
- Card fan: per-card `--arc-y`/`--arc-r` transforms (arc dip 2.5 px/step + ±2.4° rotation, −10 px overlap).
- **Affordance:** on the active player's turn, legal cards raise (−10 px) while illegal cards drop (+6 px) and dim (60% + slight grayscale) — legality computed client-side for UX only, never trusted.
- `.turn-pulse` 1.6s glow ring on the active seat's avatar; team scores count up via `AnimatedNumber` (0.5s); `button:active { scale(.96) }` global press state.
- **`prefers-reduced-motion` is a hard gate**: a global rule collapses every animation added in Phase 29 to ~0 ms (verified via computed styles: 3.4s → 1e-05s landing breathe, 0.2s → 1e-05s card transitions, 0.22s → 1e-05s reveals), on top of the pre-existing per-class Koot guard.
- **Sound [Phase 29]:** `src/sfx.ts` — synthesized WebAudio cues only (no audio assets, no music, no autoplay): `card` (play), `collect` (trick sweep), `coin` (reward claim), `deal` (new hand). AudioContext is created only from a user gesture; every cue respects the stored mute (`localStorage hokm.sfx.enabled`); failures are swallowed. Settings has a `switch-sfx` toggle. Achievement-unlock cue is deferred (no live unlock moment in the UI yet).

**Iconography:** lucide-react icons only; **no emoji in functional UI** (the hakem 👑 became a saffron-gradient Crown chip — `.hakem-badge` — on seat nodes *and* the own-hand bar). Currency icons are distinct lucide (Coins/Gem/Star).

**RTL & i18n:** `dir="rtl"` at the root; **runtime fa/en toggle** (Phase 20) — `profile.locale` (fa default) + `PATCH /api/profile`, React context locale provider + generated fa catalog (`i18n.fa.generated.ts`) + EN map in `i18n.tsx` (gotcha: EN strings go in the EN map at the top, NOT `FA_EXTRA`).

**Accessibility (Phase 21):** settings toggles — **colorblind-safe suit colors**, **left-handed layout** (mirrors the hand fan), plus reduced-motion (§15.1) and the SFX toggle. ARIA: role/aria-checked switches, aria-labels on pips.

**Empty & error states:** every async screen has skeleton loaders (rooms/shop) and calm empty states; **error banners with retry** (`ErrorBanner` — "اتصال برقرار نشد… تلاش دوباره") wired to `isError` on rooms and shop queries.

### 15.2 App shell

`src/App.tsx` is the entire client (~1.7k lines: routes, screens, and shared components — `Avatar`, `SeatView`, `CardFace`, settings rows). Auth token lives in `localStorage['hokm_session_token']` and attaches as Bearer. React Query drives all reads; SSE snapshots merge into the table state.

### 15.3 The Table screen (exact spec)

Layout top→bottom: back-to-lobby + room info; **team score zone** (blue left/red right — RTL mirrored): big Lalezar animated score, under it a **7-slot pip tally** (`Pips`, one lit pip per hand won, aria-label "n/7"); turn countdown bar with clock icon (primary tone); the **felt** (rounded, skin-driven): vignette + breathing landing zone, center ring outline, 3 seat nodes (top/right/left) with avatar+frame, name, team chip, connection dot, card count, bot badge, hakem crown chip, turn-pulse ring — the viewer's own seat is the bottom **own-hand bar** (avatar, "دست شما · تیم", hakem chip if you are hakem, card count); **trick zone** center (played cards fan toward their owner's side); **hand fan** at bottom (arc + affordances above); right side: **table chat + quick-phrase chips** (from viewer's equipped pack); banners: awaiting-trump chooser (Hakem only — 4 suit buttons), Shelem auction panel (7..13/pass + current bid + waiting state), hand won / match result overlays with rematch button; bot-fill proposal banner during lobby.

Phase-29 verification of this screen was DOM-probed mid-hand: 13 fanned cards with arc transforms, landing zone + vignette present, 2 pip rows, hakem badge present, Lalezar computed on scores, turn-pulse on the active seat, zero console errors, 375 px (iPhone SE) renders fully, reduced-motion collapses all animation.

---

## 16. Configuration (environment variables)

| Var | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | — (in-memory if absent) | Postgres connection string. **Always set it explicitly in scripts** — a masked/absent value silently falls back to in-memory and DB checks fail. |
| `PORT` | 3000 (prod) / 8080 (local) | HTTP port; must equal Railway's `PORT` and the web build's `PORT`. |
| `BASE_PATH` | `/` | Web build base. Prod/screenshot builds: `/`. (With `/api` the static mount 404s.) |
| `TELEGRAM_BOT_TOKEN` | — | Enables the Telegram polling bot + admin smoke. **In local runs use `TELEGRAM_BOT_MODE=off`** to avoid a poller war with the live deploy. |
| `TELEGRAM_BOT_MODE` | on | `off` disables polling (keep the token for payment logic). |
| `ADMIN_IDS` | — | Telegram user ids with admin role (server **and** smoke-admin must match). |
| `RATE_LIMIT_PROFILE` | production | `test` relaxes budgets except `reports.create`. |
| `HANDS_TO_WIN` | 7 | Hands needed to win a match. Smoke uses 3. |
| `TURN_TIMEOUT_MS` | 30000 | Turn timer; timeout ⇒ auto-play/auto-trump. Smoke: 5000. |
| `HAND_BREAK_MS` / `SMOKE_TURN_TIMEOUT_MS` / `BOT_MOVE_DELAY_MS` | — | Pacing for test runs (600 ms bots). |
| `BOT_FILL_WAIT_SECONDS` / `RECONNECT_GRACE_SECONDS` / `PRESENCE_TTL_MS` / `BOT_SWEEP_INTERVAL_MS` | — | Bot-fill/reconnect timing; smoke calibrates 3/10/1500/400 and asserts via `/health/stats`. |

---

## 17. Local Development

```bash
# 1. Postgres (Debian cluster)
pg_ctlcluster 15 main start          # role hokm/hokm, db hokm

# 2. Install + build
pnpm install
pnpm run build                        # typecheck + build all (web needs PORT + BASE_PATH env)
pnpm --filter @workspace/api-server run migrate   # or let boot auto-migrate

# 3. Run the API (serves web dist at :8080)
DATABASE_URL=postgres://hokm:hokm@localhost:5432/hokm PORT=8080 BASE_PATH=/ \
RATE_LIMIT_PROFILE=test TELEGRAM_BOT_MODE=off node artifacts/api-server/dist/index.mjs

# 4. Useful commands
pnpm run typecheck                    # all packages
pnpm --filter @workspace/api-spec run codegen   # regen API client after openapi.yaml edits
pnpm run typecheck:libs               # regen lib/db types after schema edits
bash scripts/run-smoke.sh --fresh-db  # full suite (§19)
node scripts/load-test.mjs            # load benchmark
bash scripts/backup-db.sh             # DB backup/restore
```

**UI screenshot testing recipe (gotcha-hardened):** build web with `PORT=8080 BASE_PATH=/`; Playwright ESM scripts must live in `/tmp` (bare imports resolve from the script's own directory — next to `/tmp/node_modules`); set the token via `localStorage.setItem('hokm_session_token', …)`; guest-login **before** `goto` on auth-gated screens; a disconnect kills the server — relaunch and `curl /api/healthz` before reuse. Committed screenshots are downscaled JPEGs (~40 KB each) — never commit multi-MB PNGs.

---

## 18. Deployment & Operations [Railway + Neon — canonical: docs/deploy.md]

- **Single service** on Railway: https://hokm-arena-production.up.railway.app. **Auto-deploys on push to `main`** (git remote is named `github`, not `origin`).
- Start command: `node --enable-source-maps artifacts/api-server/dist/index.mjs`; Railway `PORT` = 3000 matching the Dockerfile `EXPOSE`; watch the Deploy tab logs for the `[boot]` banner.
- **Neon Postgres** via `DATABASE_URL`; migrations auto-run at boot (Drizzle).
- Historical docs: `render-telegram.md` / `snapdeploy.md` / `deploy-free.md` (superseded — `deploy.md` is canonical). Deployment lives on Railway after SnapDeploy/Render build failures; pnpm ≥12 needs `allowBuilds` in config.
- Backups: `scripts/backup-db.sh` / `restore-db.sh`.
- Prod verification checklist after each phase: health/stats, guest auth, lobby, profile, shop, history, full room flow (create→join→ready→start→trump→play), rankings — all against the live URL.

---

## 19. Testing & Verification Strategy

**The project's discipline: claims must be re-verified, not assumed.** Every phase report re-checks its claims against a running system; smoke assertions are exact invariants, not vibes.

- **`scripts/run-smoke.sh [--fresh-db]`** — the one-command gate: drops/recreates `hokm`, migrates, boots the server with calibrated test env (`HANDS_TO_WIN=3`, `BOT_MOVE_DELAY_MS=600`, `TURN_TIMEOUT_MS=5000`, `SMOKE_TURN_TIMEOUT_MS` synced, explicit `DATABASE_URL`, `RATE_LIMIT_PROFILE=test`), runs the full suite. **Current: 308/308 checks on a fresh DB (~4 min), 23/23 tables.** (Count can vary ±3 by match-outcome randomness: auto-deal lines scale with hands played; the prize-entry check only prints when the host's team wins — documented as benign.) Covers: auth (incl. tamper-reject), rooms/stakes/escrow, full ranked + stake matches with real trump play, Shelem auction (bid order, all-pass re-deal, contract outcome), timers, spectators (chat/play rejection), chat + profanity + quick-phrase validation, economy ledger exactness, wheel/daily/referral, VIP/pass claims (403-before-400 ordering), partners lifecycle, clans, tournaments, achievements invariants (Σdecl = hands, ΣhandsWon = 2×hands, tricks = 13×hands, collection % exact, /auth/me parity, Tehran-season detection), persistence round-trips, SSE, bots, GDPR, admin, health.
  - **Structure gotcha:** the helper functions (`stateOf`, `playMatch`…) live inside one giant `{ }` block in `smoke-multiplayer.mjs`; new sections must be inserted **inside that block** (before the lone `}`), or they raise ReferenceError at runtime while `node --check` still passes.
- **`scripts/test-timers.mjs`** — Phase 9 turn-timer suite: auto-trump, auto-play, timeout settlement, cleanup on game end/force-close/room-empty. Run only when `turnTimeoutMs < 1000`.
- **`scripts/smoke-admin.mjs`** — admin suite; requires Telegram config on **both** server and script; refuses to run otherwise (sandbox inherits the real prod token).
- **`scripts/load-test.mjs`** — latest verified run: **841 requests, 897 rps, p95 127 ms, 0 transport errors, 0 throttles** under the production rate-limit profile. 429s under load are *expected* behavior and reported as such.
- **Playwright DOM probes** for UI phases (§15.3) — computed styles, `data-testid` presence, console/page-error capture, reduced-motion verification.
- **`scripts/verify-db.mjs`** — schema/DB sanity (23 tables).
- **Rerun rule:** after `dropdb/createdb` + migrate, stale season rows must be re-created (rankings/tournament checks fail on old W38 rows).

---

## 20. The Complete 200-Feature Wishlist Catalog

**Provenance & honesty note — read this first.** The project was specced against a 200-item wishlist shared with a parallel Python implementation. The stored audit artifact (`FEATURE_AUDIT_200_PHASE7.md`) names ~60 items verbatim and **compressed the remaining items into ranges** ("All others ❌") without storing individual names; the original wishlist text itself was never committed. In the tables below:
- Unmarked names are **verbatim from the audit**.
- **▸** marks a slot whose name was never stored; the name given is a faithful reconstruction from the category definition, the audit's parenthetical hints (e.g. "Sheikh Lotfollah, Eslimi, Simorgh, Kashan — real Iranian references"), and the implemented codebase. Anyone extending this catalog should treat ▸ names as descriptive slots, not gospel.
- **Status is current (Phase 29, 2026-09-15)** — not the Phase-7 snapshot. ✅ implemented & verified · 🟡 partial/deferred · ❌ planned/not built. The Phase-28 re-audit scored the catalog 84 ✅ / 6 🟡 / 110 ❌ (42% fully verified); Phase 29 additionally closed item 37/30 (illegal-card dimming) and most of A/B's animation slots.

### A. Iranian Visual Identity (1–22)

| # | Feature | Status | Notes / where |
|---|---|---|---|
| 1 | Persian color palette | ✅ | Lapis night / saffron / turquoise / cream token system in `index.css` (Phases 14, 29) |
| 2 | ▸ Persian texture & pattern backgrounds (khatam/Eslimi) | 🟡 | khatam CSS pattern on card backs; full-page Eslimi texture not built |
| 3 | ▸ Persian night-garden theme | ✅ | The core visual system (night-garden felt + night sky) |
| 4 | ▸ Persian typographic scale | ✅ | `.t-*` utilities, 12→64 (Phase 29) |
| 5 | ▸ Iranian motif & place naming in content | ✅ | Sheikh Lotfollah, Kashan, Eslimi, Simorgh across shop/table content |
| 6 | Persian font | ✅ | Vazirmatn body + Lalezar display (Phase 29) |
| 7 | Tile-work card backs | ✅ | Named/sellable AND rendered in-game (wired in Phase 8) |
| 8 | ▸ Persian suit system (دل/پیک/خشت/گیشنیز) | ✅ | Persian keys are the wire format & DB keys; suit-tinted cards |
| 9 | ▸ Persian rank labels on cards | ❌ | Cards show Latin ranks (A/K/Q/J/10…) — Persian rank labels not built |
| 10 | ▸ Miniature-style card face art | ❌ | Planned — no illustrated card faces yet |
| 11 | ▸ Simorgh motif in game feel | 🟡 | Simorgh names a celebration item + skins; no dedicated animation |
| 12 | ▸ Kashan carpet table felt | ✅ | Kashan table skin, rendered |
| 13 | ▸ Persian-first microcopy | ✅ | All default copy is natural Persian |
| 14 | Persian numerals | ✅ | `Intl.NumberFormat('fa-IR')` everywhere (verified) |
| 15 | Full RTL | ✅ | `dir="rtl"` root, RTL-aware transforms |
| 16 | Bilingual | ✅ | Runtime fa/en toggle + `profile.locale` (Phase 20) |
| 17 | ▸ Persian achievement titles | ✅ | Generated fa-numeral tier titles (Phase 27) |
| 18 | ▸ Persian seasonal content | ✅ | 4 Tehran-season achievement defs; `Intl` Asia/Tehran month |
| 19 | ▸ Persian rarity names | ✅ | عادی / کمیاب / حماسی / افسانه‌ای |
| 20 | ▸ Culturally-correct iconography | ✅ | lucide icon set; distinct currency icons; no functional emoji |
| 21 | ▸ RTL-safe animations | ✅ | Phase-29 motion is transform-based and direction-agnostic |
| 22 | ▸ Persian calendar/timezone handling | ✅ | Tehran-day analytics (+03:30), ISO-week seasons, Tehran-season defs |

### B. 3D Cards & Table (23–48)

| # | Feature | Status | Notes |
|---|---|---|---|
| 23 | ▸ True 3D card engine | ❌ | 2.5D CSS approach chosen; no three.js |
| 24 | ▸ 3D card flip animation | 🟡 | Reveal/transition effects exist; no true 3D flip |
| 25 | ▸ Deal animation | ✅ | Staggered `.card-deal` (45 ms/card) |
| 26 | ▸ Card throw motion to trick zone | ✅ | Flying-card animation with owner-side offsets |
| 27 | ▸ Trick sweep-to-winner animation | ✅ | `setSweep` collect animation |
| 28 | ▸ Fanned arc hand layout | ✅ | `--arc-y`/`--arc-r` per card (Phase 29) |
| 29 | ▸ Playable-card raise affordance | ✅ | Legal −10px raise vs illegal +6px drop (Phase 29) |
| 30 | ▸ Illegal-card dimming affordance | ✅ | 60% opacity + grayscale (Phase 29; server always enforced legality) |
| 31 | ▸ Felt vignette & depth | ✅ | `.felt-vignette` (Phase 29) |
| 32 | ▸ Breathing landing zone | ✅ | `.felt-landing` 3.4s breathe (collapses under reduced-motion) |
| 33 | ▸ Active-turn pulse ring | ✅ | `.turn-pulse` 1.6s glow on seat avatar |
| 34 | ▸ Score pip tallies | ✅ | 7-slot `Pips` per team with aria labels (Phase 29) |
| 35 | ▸ Hakem crown badge | ✅ | Saffron lucide crown chip on seats + own bar (Phase 29) |
| 36 | ▸ Animated score counters | ✅ | `AnimatedNumber` count-up + tabular-nums (Phase 29) |
| 37 | Illegal-card dimming | ✅ | (= slot 30; the named audit item, closed by Phase 29) |
| 38 | ▸ Turn countdown UI | ✅ | Countdown bar + clock icon, auto-play warning |
| 39 | ▸ Card backs rendered in-game | ✅ | Wired Phase 8 |
| 40 | ▸ Table skins rendered in-game | ✅ | Wired Phase 8 |
| 41 | ▸ Avatar frames rendered everywhere | ✅ | Wired Phase 8 |
| 42 | ▸ Simorgh Koot celebration flight | 🟡 | Item sold + CSS effect; full flight deferred (see 104) |
| 43 | ▸ Win celebration (confetti) | 🟡 | Result banners + sweep; no confetti burst yet |
| 44 | ▸ Flying-card trick collection | ✅ | Cards fan toward their owner's side |
| 45 | ▸ Card play SFX | ✅ | Synthesized cue (Phase 29 `sfx.ts`) |
| 46 | ▸ Trick collect SFX | ✅ | Synthesized cue (Phase 29) |
| 47 | Haptic feedback | ❌ | Not built (web + Telegram WebView limits noted) |
| 48 | ▸ Camera/parallax table tilt | ❌ | Planned polish |

### C. Game Modes & Rules (49–72)

| # | Feature | Status | Notes |
|---|---|---|---|
| 49 | Classic 4-player Hokm | ✅ | Smoke-tested end to end |
| 50 | ▸ 3-player Hokm | ❌ | Planned |
| 51 | ▸ 2-player Hokm | ❌ | Planned |
| 52 | ▸ Shelem (شلم) variant | ✅ | Phase 21 auction mode, full rules (§4.3) |
| 53 | ▸ Hokm-e-Nares | ❌ | Planned |
| 54 | ▸ Custom rule toggles | ❌ | Planned |
| 55 | ▸ Invite code / link sharing | ✅ | `POST /rooms/:id/invite` |
| 56 | Quick Match | ✅ | `POST /quick-match/join`, auto-start |
| 57 | Private rooms + invite | ✅ | Smoke-tested |
| 58 | ▸ Rematch flow | ✅ | Same room, fresh match, re-snapshot |
| 59 | Bot/AI opponents | ✅ | Phase 16 bot fill (unanimous vote), bots excluded from pass points |
| 60 | AI partner fill-in on disconnect | ✅ | Phase 17 |
| 61 | Reconnect grace period | ✅ | Phase 17 (held + auto-played seats) |
| 62 | Spectator mode | ✅ | `isSpectator`, chat/play/bid/trump all rejected |
| 63 | Ranked ladder | ✅ | Verified rating changes (1000→1027) |
| 64 | ▸ Unranked casual mode | ✅ | Stakeless rooms |
| 65 | Bet/stake tables | ✅ | Escrowed entry fee, verified debit |
| 66 | ▸ Spectate from lobby | 🟡 | Spectator via table URL works; lobby spectate list not built |
| 67 | Tournaments | ✅ | Weekly, entry fees, standings |
| 68 | ▸ Tournament standings page | ✅ | On Rankings |
| 69 | ▸ Fixed-partner team mode | ✅ | Yar system (Phase 23) + partner seating in ranked quick-match |
| 70 | ▸ Server-side replay log | ✅ | 540+ logged plays verified |
| 71 | ▸ Turn timers | ✅ | Phase 9 + timer suite |
| 72 | ▸ Auto-trump / auto-play AFK handling | ✅ | Deterministic, timer-driven |

### D. Economy (73–95)

| # | Feature | Status | Notes |
|---|---|---|---|
| 73 | Coins | ✅ | Soft currency, ledger-backed |
| 74 | Stars | ✅ | VIP (500/30d) + Pass Premium (250) via real Telegram invoices (Phase 24) |
| 75 | Gems | ✅ | Third currency, gem-priced items |
| 76 | Daily login bonus | ✅ | 7-day escalating, idempotent |
| 77 | ▸ Reward escalation & streaks | ✅ | Wheel streak history + daily array |
| 78 | ▸ Tournament prize pools | ✅ | Prize-entry ledger |
| 79 | ▸ Stake escrow & payout | ✅ | Verified |
| 80 | ▸ Win/loss payout formula | ✅ | Coins/XP at settlement |
| 81 | Lucky wheel | ✅ | Phase 19, daily free spin, VIP 2× |
| 82 | ▸ VIP membership | ✅ | Phase 24 (`vip_until` now persists correctly) |
| 83 | Coin packages via Stars | 🟡 | Invoice links minted; no live-purchase end-to-end verification |
| 84 | ▸ Currency conversion | ❌ | Planned |
| 85 | ▸ Currency gifting | ❌ | Planned |
| 86 | ▸ Trading | ❌ | Planned |
| 87 | Referral program | ✅ | Phase 19 + poison fix (2026-09-15) |
| 88 | ▸ Spend caps / fair-play limits | ❌ | Planned |
| 89 | Transaction history | ✅ | Ledger in-app |
| 90 | ▸ Double-spend-safe purchases | ✅ | `purchaseInFlight` lock + idempotency (verified live) |
| 91 | ▸ Payment verification / recovery | 🟡 | Server-minted payload verification; no refund flow |
| 92 | ▸ Economy audit logging | ✅ | Audit entries for grants/economy actions |
| 93 | ▸ Bot-economy exclusion | ✅ | Bots excluded from pass points/leaderboards |
| 94 | ▸ Admin currency grants | ✅ | Audit-logged |
| 95 | ▸ Anti-farm guards | ❌ | Planned (see 169–170) |

### E. Shop & Cosmetics (96–120)

| # | Feature | Status | Notes |
|---|---|---|---|
| 96 | Card back skins | ✅ | Wired Phase 8 |
| 97 | ▸ Multiple card-back designs | ✅ | Sheikh Lotfollah tile, khatam, … |
| 98 | Table themes | ✅ | Kashan carpet, Persian night, … |
| 99 | Avatar frames | ✅ | Wired |
| 100 | ▸ Profile banners | ✅ | Phase 26 |
| 101 | ▸ Table props | ✅ | Phase 26 (qalyan/chai/nuts chips on felt) |
| 102 | ▸ Quick-phrase packs | ✅ | Phase 26 |
| 103 | ▸ Pack equip + snapshot semantics | ✅ | Snapshot at match start |
| 104 | Koot celebration effects | 🟡 | Simorgh item sells; full animation deferred |
| 105 | ▸ Quick-chat emote chips | ✅ | Covered by quick phrases (152) |
| 106 | ▸ Shop catalog browsing | ✅ | Shop screen, skeletons, error+retry |
| 107 | ▸ Item previews in shop | 🟡 | Named previews; no 3D preview |
| 108 | ▸ VIP-only items | ✅ | Hidden + 403 (Phase 24) |
| 109 | ▸ Featured/rotating shop rows | ❌ | Planned |
| 110 | ▸ Bundles | ❌ | Planned |
| 111 | ▸ Cosmetic gifting | ❌ | Planned |
| 112 | ▸ Profile showcase | ✅ | Equipped banner/frame showcase |
| 113 | ▸ Collection tracking % | ✅ | Exact % on profile (4/201 = ۲٪ verified) |
| 114 | ▸ Inventory listing | ✅ | `GET /profile/inventory` |
| 115 | ▸ Equip/unequip flow | ✅ | 6 equip slots |
| 116 | ▸ Cosmetic snapshot at match start | ✅ | Same semantics as card backs |
| 117 | Rarity tiers | ✅ | کمیاب/حماسی/افسانه‌ای consistent |
| 118 | ▸ Multi-currency pricing | ✅ | Coin/gem/Stars per item |
| 119 | ▸ Purchase race-safety | ✅ | Double-click safe (verified: 200+400 pair) |
| 120 | ▸ Seasonal/limited cosmetics | ❌ | Planned |

### F. XP, Levels & Progression (121–140)

| # | Feature | Status | Notes |
|---|---|---|---|
| 121 | XP per match | ✅ | Per-hand deltas verified |
| 122 | Rank titles | ✅ | `levelTitleFor`, تازه‌وارد → شاهنشاه (L40) |
| 123 | ▸ XP curve by level | ✅ | Level curve in progression.ts |
| 124 | ▸ Level-up rewards | 🟡 | Payouts exist; explicit level-up grant ceremony not built |
| 125 | Achievements | ✅ | **201 definitions** (Phase 27) |
| 126 | ▸ Achievement tier families | ✅ | 30 families, generated fa titles, scaled rewards |
| 127 | ▸ Per-suit trump achievements | ✅ | trump-{suit}-{5,25,100} + win tiers (Phase 27) |
| 128 | ▸ Trump declaration/win achievements | ✅ | Counted async + at settle |
| 129 | ▸ Achievement rewards | ✅ | `min(5000, base×(i+1))` coins |
| 130 | Detailed stats | ✅ | Hakem wins, streaks, per-suit trump metrics (Phase 27) |
| 131 | ▸ Match history | ✅ | History endpoint + profile |
| 132 | Match history + replay | ✅ | Full server-side play log |
| 133 | ▸ Replay playback UI | ❌ | Log complete; theater not built |
| 134 | Leaderboards | ✅ | Player + partner (top 12) + tournament |
| 135 | Weekly quests | ✅ | Calendar-week aligned |
| 136 | Daily missions | ✅ | Idempotent claims (30/30, 1/1, 2/2 verified) |
| 137 | ▸ Season pass | ✅ | Phase 24, ISO-week seasons |
| 138 | ▸ Free + premium tracks | ✅ | 18 tiers |
| 139 | ▸ Premium pass purchase | ✅ | 250 XTR; 403-before-400 ordering verified |
| 140 | ▸ Weekly season rollover | ✅ | New season row per ISO week |

### G. Social & Telegram (141–165)

| # | Feature | Status | Notes |
|---|---|---|---|
| 141 | Telegram auto-auth | ✅ | initData HMAC accept + tamper-reject |
| 142 | ▸ Guest/web auth fallback | ✅ | JWT guest tokens for browser/dev |
| 143 | ▸ Telegram deep-link invites | ❌ | Codes exist; t.me deep links planned |
| 144 | ▸ Telegram share buttons | 🟡 | Referral share exists; room share partial |
| 145 | ▸ Mini App theme integration | ❌ | Custom theme by design; tg themeParams not wired |
| 146 | ▸ Telegram-native haptics | ❌ | (see 47) |
| 147 | Friends list | ✅ | Smoke-tested |
| 148 | Clans/Guilds | ✅ | create/join/leave/roster |
| 149 | ▸ Clan roster/roles | ✅ | Member listing |
| 150 | ▸ Clan leaderboard | ❌ | Planned |
| 151 | Table chat | ✅ | Rate-limited, profanity-filtered |
| 152 | ▸ Quick phrases | ✅ | Phase 26, snapshot-validated (foreign pack ⇒ 400) |
| 153 | ▸ Profanity filter | ✅ | Reject severe, mask mild (fa+en) |
| 154 | ▸ Chat rate limit | ✅ | Per-endpoint bucket |
| 155 | Report & block | ✅ | Admin resolve flow verified |
| 156 | ▸ Admin resolution flow | ✅ | (=155 companion) |
| 157 | ▸ Moderation audit trail | ✅ | Audit entries |
| 158 | ▸ Yar fixed-partner system | ✅ | Phase 23 |
| 159 | ▸ Partnership W-L records | ✅ | Tick once per ranked match |
| 160 | ▸ Partnership rating | ✅ | +12/−8, floor 0 |
| 161 | ▸ Partner invitations | ✅ | Rate-limited 10/min |
| 162 | ▸ Online presence | ✅ | SSE/auth/heartbeat TTL |
| 163 | ▸ In-app notifications | ✅ | Friends/match notifications |
| 164 | ▸ Message reactions | ❌ | Planned |
| 165 | ▸ Do-not-disturb mode | ❌ | Planned |

### H. Tech, UX, Trust (166–190)

| # | Feature | Status | Notes |
|---|---|---|---|
| 166 | Server-authoritative | ✅ | Opponent hands never leave the server (verified) |
| 167 | ▸ Server-side legality enforcement | ✅ | Follow-suit 400s, engine guards |
| 168 | WebSocket/real-time | ✅ | SSE by design (functionally real-time) |
| 169 | Anti-collusion | ❌ | Planned |
| 170 | Anti-farm | ❌ | Planned |
| 171 | ▸ Strict request validation | ✅ | Generated zod schemas on every route |
| 172 | ▸ Rate-limit profiles | ✅ | production/test, `reports.create` always strict |
| 173 | ▸ Persistent match snapshots | ✅ | Survive restart (Postgres hydration) |
| 174 | ▸ Mid-match reconnect/restore | ✅ | Snapshot restore + grace |
| 175 | ▸ Idle room sweeping | ✅ | Finished/waiting/matched-room sweeps |
| 176 | ▸ In-memory fallback mode | ✅ | Dev/no-DB operation |
| 177 | ▸ Token auth & HMAC integrity | ✅ | Bearer JWTs; tamper-reject |
| 178 | ▸ Structured error discipline | ✅ | 400/403/404/409/429 with Persian messages |
| 179 | Accessibility | ✅ | Colorblind + left-handed + reduced-motion + SFX toggle (Phases 21/29) |
| 180 | ▸ Admin analytics | ✅ | Phase 25 (DAU/matches/sessions, Tehran-day) |
| 181 | ▸ GDPR export & delete | ✅ | Phase 25, transactional, audit-logged |
| 182 | ▸ Data retention policy | ❌ | Planned |
| 183 | ▸ Audit log | ✅ | Full admin/economy audit trail |
| 184 | ▸ Health/stats endpoints | ✅ | `/healthz` + `/health/stats` (config introspection) |
| 185 | Admin panel | ✅ | Ban/grant/close/audit, tested |
| 186 | ▸ Structured logging | ✅ | pino, `[boot]` banner |
| 187 | Rate limiting | ✅ | Global + per-endpoint sliding window, live-verified |
| 188 | ▸ Migration discipline | ✅ | Numbered migrations, 1:1 with schema |
| 189 | ▸ API contract codegen | ✅ | OpenAPI → zod + react hooks (Orval) |
| 190 | ▸ Backup/restore tooling | ✅ | `backup-db.sh` / `restore-db.sh` + load-test harness |

### I. Signature "Wow" Features (191–200)

The audit recorded this category as **0 implemented** and explicitly noted these are "large standalone efforts, not oversights" — the original wishlist never individually named them in any stored artifact. The reserved slots and current candidate directions:

| # | ▸ Candidate direction | Status |
|---|---|---|
| 191 | Simorgh victory flight (full framer-motion set piece) | ❌ planned |
| 192 | Match replay theater (scrub a logged match end-to-end) | ❌ planned (log data already complete) |
| 193 | Nowruz/Persian-holiday live events | ❌ planned |
| 194 | Voice chat at the table | ❌ planned |
| 195 | Live tournament broadcast/spectator cast | ❌ planned |
| 196 | True 3D table with camera moves | ❌ planned |
| 197 | Global daily challenge (everyone plays the same deal) | ❌ planned |
| 198 | 3D collection album | ❌ planned |
| 199 | Golden Koot jackpot wheel | ❌ planned |
| 200 | Signature "Shahanshah" end-of-season ceremony | ❌ planned |

---

## 21. Beyond the 200 (implemented capabilities not in the wishlist)

- **Bot fill by unanimous room vote with cooldown** (Phase 16) and **reconnect grace with held/auto-played seats** (Phase 17) — the audit originally scored these as absent; they now exceed the wishlist's simple "AI fill" idea.
- **Race-condition hardening pass** (2026-09-15, `docs/hardening-2026-09-15.md`): VIP-expiry persistence fix (P0), referral poison-draft fix, synchronous room-start claim, purchase double-spend lock, idempotent identity-checked SSE cleanup — all live-verified (e.g. parallel purchases → 200+400).
- **Full test infrastructure** as a product feature: one-command fresh-DB smoke gate, timer suite, admin suite, load harness, DB verifier, crash-safe suites with full summaries.
- **Design-token discipline**: every color in the app flows through CSS custom properties; suit colors and elevation utilities are named tokens — a future theme can restyle the game without touching components.
- **Phase-29 UX polish layer**: animated counters, pip tallies, fanned arc hand with legality affordances, felt vignette + landing zone, turn pulse, synthesized SFX with mute, error banners with retry, safe-area insets, reduced-motion guarantees, Lalezar display typography.
- **Prod-grade deploy & ops**: Railway auto-deploy with boot banner, Neon Postgres, canonical deploy guide, backup/restore runbook.

---

## 22. Known Limitations & Honest Gaps (do not paper over these)

1. **No anti-collusion / anti-farm detection** (169/170/95) — the ledger and bot exclusions are the trust floor, not a detector.
2. **Coin packages via Stars never end-to-end verified with a live Telegram payment** (83) — invoice minting is verified, purchase completion isn't.
3. **Replay theater, 3D cards, haptics, voice, holiday events** — wishlist section I entirely planned.
4. **Dark mode** keeps its existing considered palette; no separate re-authored dark ramp (Phase 29 deferral).
5. **Achievement-unlock SFX** deferred (no live unlock moment in UI yet).
6. **No Telegram themeParams integration** (custom theme by design decision, not oversight).
7. **Smoke count can drift ±3 by match randomness** (documented benign variance — auto-deal lines and conditional prize-entry check).
8. **Error logs** previously printed access tokens (P2 — fixed in hardening pass); GDPR export previously included co-player names (fixed).

---

## 23. Implementation History (Phase Log)

| Phase | Delivered | Report |
|---|---|---|
| 1–2 | Foundation: Express server, Hokm engine, auth, rooms, table play | (pre-report era) |
| 3–5 | Delivery phases (engine hardening, lobby, profile) | phase-3/4/5 reports |
| 6 | Economy, competitive depth & events (missions, quests, clans, tournaments, friends, replay) + blueprint gap-fill | phase-6 |
| 7 | Security, moderation, testing & production — **130/130 smoke**, the phase-7 200-item audit baseline (66 ✅) | phase-7 |
| 8 | Cosmetics wiring (skins/frames rendered in-game) + verification & persistence | phase-8 |
| 9 | Turn-timer reliability (auto-trump/auto-play, cleanup) + timer suite | phase-9 |
| 10 | Telegram & admin acceptance | phase-10 |
| 11 | Test-harness cleanup & final release | phase-11 |
| 12 | Production Railway + Neon deploy & verification (two prod fixes: hydrateRooms botFill fields; finished-room sweep) | phase-12 |
| 16–17 | Bot fill (vote) + reconnect grace | (memoranda; docs start again at 24) |
| 18 | Achievements 8→50 (15 counters, migration 0003) | — |
| 19 | Lucky wheel + referral program (migration 0004) | — |
| 20 | English locale toggle (migration 0005) | — |
| 21 | Accessibility settings + Shelem variant | — |
| 22 | Prod verification + UI hardening | — |
| 23 | Yar fixed-partner system (migration 0006) | — |
| 24 | VIP Stars subscription + seasonal battle pass (migration 0007); prod-verified | phase-24 |
| 25 | Admin analytics + GDPR export/delete | phase-25 |
| 26 | Table props + quick-phrase packs + profile banners (migration 0008) | phase-26 |
| 27 | Achievements 50→**201** (migration 0009); 311/311 | — |
| 28 | Final integration pass: 200-item re-audit (84 ✅/6 🟡/110 ❌), fresh-DB smoke 308/308, load test 897 rps p95 127 ms | phase-28 |
| 2026-09-15 | Hardening pass (5 race-condition fixes) + **Phase 29 UI/UX visual rebuild** (Lalezar, felt depth, fan affordances, SFX, a11y gates) — smoke 308/308 | hardening doc + phase-29 |

---

## 24. Gotchas Reference (hard-won; respect these)

**Engine/game**
- Hakem ALWAYS rotates to the next seat on the winning team — never the same seat twice; same-seat streak achievements are unreachable by design.
- `achievementsFor` clamps progress at target — exact-counter tests must use unclamped tiers.
- `viewFor` does **not** spread `MatchState` — new match fields must be exposed explicitly (Phase 21 `bidding` lesson).
- Cosmetics (incl. phrase packs) snapshot at match **start** — test flows must buy+equip before starting the room.

**Persistence/DB**
- Without an explicit `DATABASE_URL` the server silently runs in-memory (FATAL log line) and DB checks fail — always set it in scripts.
- Postgres cluster must be up (`pg_ctlcluster 15 main start`) before `run-smoke.sh --fresh-db`; kill all server connections before `dropdb` (restart the cluster if needed).
- `$1` used twice in one SQL statement = ONE bind value — `[playerId, playerId]` fails with "bind supplies 2".
- Never hand-edit `lib/api-zod/dist/generated` — add to `openapi.yaml`, then codegen.
- `lib/db` has no build script — use `pnpm run typecheck:libs` to regenerate its dist after schema edits.

**Testing**
- Smoke helpers live inside one giant `{ }` block — insert new sections inside it or face runtime ReferenceErrors that `node --check` won't catch.
- Presence is heartbeat-driven — silent HTTP guests get bot-replaced mid-test; the harness heartbeats.
- Admin smoke needs matching `TELEGRAM_BOT_TOKEN` + `ADMIN_IDS` on BOTH server and script.
- Stale season rows break rankings/tournament checks after a fresh DB rebuild — recreate them.
- Playwright ESM scripts must live in `/tmp`; guest-login before `goto`; a disconnect kills the background server.
- Web build needs `PORT` + `BASE_PATH` env at build time; screenshot builds use `PORT=8080 BASE_PATH=/` (with `/api` the static mount 404s → blank page).
- tmux tool capture can fail — use `bash tmux capture-pane -t <session>`; disconnects kill backgrounded jobs — use `nohup` and poll logs.
- **Commit hygiene:** never commit multi-MB screenshots (downscale to ~40 KB JPEGs) — a 14 MB PNG batch once ballooned the repo 20×.

**Web client**
- Hooks in `Table()` must sit AFTER `const table = tableQuery.data` — the `if (!table)` early return makes top-of-component hooks throw React error #310 (the ErrorBoundary swallows it; `pageerror` never fires).
- EN strings belong in the EN map at the top of `i18n.tsx`, NOT `FA_EXTRA`.
- pnpm ≥12 needs `allowBuilds`; the git remote is named `github`, not `origin`.

---

## 25. Document Map

- `docs/deploy.md` — **canonical** production deploy guide (Railway + Neon). (`deploy-free.md`, `render-telegram.md`, `snapdeploy.md` are superseded history.)
- `docs/phase-*.md` — phase plans & reports (the audit trail; claims were re-verified in each).
- `docs/hardening-2026-09-15.md` — the five race-condition fixes with live-verification evidence.
- `docs/shots-phase-29/` — compressed before/after UI screenshots (downscaled JPEGs).
- `lib/api-spec/openapi.yaml` — the API contract (source of truth).
- `lib/db/` — schema + migrations 0001–0009.
- `FEATURE_AUDIT_200_PHASE7.md` (external upload) — the original 200-item audit baseline referenced by §20.

*This README supersedes `replit.md` as the project's overview document. Last updated: Phase 29, 2026-09-15 (commit history on `main` reflects all changes).*
