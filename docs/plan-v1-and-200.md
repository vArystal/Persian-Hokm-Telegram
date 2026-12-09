# Plan: V1 Playable → the 200-Feature Catalog

Owner's direction (2026-12-09): **first version, the target is playable; then complete all 200
features and implement them.**

This document is the working plan. The catalog itself stays where it lives: `README.md` §20
(verbatim names + honest per-feature status) backed by `docs/wishlist-200.md`. Every phase below
must flip the matching README rows when it lands.

---

## 1. V1 — "playable" (definition and current state)

**Definition of V1:** a real player can open the bot, sign in, sit at a table with real rules
enforced server-side, play hands to a result, and see that result counted on the ladder and in
their profile — all on a stable, always-available host.

### Verified live on 2026-12-09 (production, not local)

| Check | Evidence |
|---|---|
| Host awake | `GET /api/healthz` → `{"status":"ok"}` (Render free, cold start 27s, now kept awake) |
| Guest/Telegram sign-in | `POST /api/auth/guest` → real JWT, session persisted in Supabase |
| Quick match → bot game | `POST /api/quick-match/join` then `play-bots` after 5.6s → room created |
| Real match state | `GET /api/tables/:id/state` → 4 seats (1 human + 3 bots), 5 cards each, hakem + turn assigned |
| Ladder reads real data | `GET /api/rankings?period=all` → merged historical players with ratings |
| Shop catalog | `GET /api/shop/catalog` → 29 items incl. «میز گنجفه‌ی ایرانی» |
| Frontend serves | SPA bundle `assets/index-*.js` on the Render origin |
| Telegram entry | Bot `@Hokmgamebbot` menu button → `web_app` https://persian-hokm-telegram.onrender.com/ (set via Bot API, read back verified) |
| Never sleeps | Workflow «Hokm Keep Alive» → `hokmKeepAlive` pings `/api/healthz` every 5 min |

### V1 gates (all currently green)

1. Typecheck + build green on `main`.
2. i18n guard PASS (every literal `t()` key exists in fa + en; no hardcoded Persian in UI).
3. Smoke suite green on a fresh migrated DB.
4. Live `/api/healthz` 200 and one complete bot match reachable through the API.
5. Commits pushed to `github main` immediately (standing instruction).

### V1 operational notes

- Render free sleeps after 15 min without traffic; the 5-minute ping prevents it. If the ping
  ever fails, the first player after a sleep waits ~30-50s.
- Supabase free pauses after a week with no traffic. The live game's own traffic prevents it;
  the keep-alive ping also keeps it warm.
- Owner-only remaining action: nothing required. (Optionally set the Main Mini App URL in
  BotFather; the menu button already opens the app.)

---

## 2. The 200-feature baseline (honest, from README §20)

- ✅ implemented & verified: **61**
- 🟡 partial/deferred: **32**
- ❌ planned/not built: **107**

Tracks (verbatim catalog sections):

| Track | Section | # | Theme |
|---|---|---|---|
| A | 1–22 | 22 | Iranian visual identity & theming |
| B | 23–48 | 26 | 3D cards & game table |
| C | 49–72 | 24 | Game modes & rules |
| D | 73–95 | 23 | Economy |
| E | 96–120 | 25 | Shop & cosmetics |
| F | 121–140 | 20 | XP, levels & progression |
| G | 141–165 | 25 | Social & Telegram |
| H | 166–190 | 25 | Tech, UX polish & trust |
| I | 191–200 | 10 | Signature "wow" (⭐) |

---

## 3. Execution order (each phase = one shippable increment)

Order is by player impact per unit of risk. Each phase ends with: typecheck, i18n guard, build,
the relevant probes/smoke, README row updates, commit + push, and a short evidence note here.

| Phase | Scope | Track | Target features | Why here |
|---|---|---|---|---|
| **P1** | Finish partial rules/modes gaps that touch live play (what the table actually needs next) | C | the 🟡 items in 49–72 | Rules depth is the game |
| **P2** | Table & cards: the remaining 🟡/❌ in 23–48 that players see every hand | B | card sorting, last-trick review, table felt/skins gaps, bot difficulty levels | Highest visible impact |
| **P3** | Economy correctness & sinks/sources | D | the ❌ in 73–95 | Coins must mean something |
| **P4** | Shop & cosmetics breadth | E | the ❌ in 96–120 (card backs, carpets, avatars) | Retention + monetization surface |
| **P5** | Progression depth | F | the ❌ in 121–140 | Long-term retention |
| **P6** | Social & Telegram surface | G | the ❌ in 141–165 (invites, friends, clans, sharing) | Growth loop |
| **P7** | Iranian identity art pass | A | the ❌ in 1–22 (eslimi borders, girih felt, regional carpets) | Identity polish, heavy art work |
| **P8** | Tech, UX polish & trust | H | the ❌ in 166–190 | Accessibility, performance, trust |
| **P9** | Signature ⭐ features | I | 191–200 | The ten "wow" items, last because they build on everything above |

Phases are deliberately sized at roughly one working session each; a phase that grows gets split
rather than stretched. Nothing in P3–P9 may regress the P1/P2 playable loop: the live bot-match
probe is re-run at the end of every phase.

---

## 4. Definition of done (per feature, not per phase)

A catalog row flips to ✅ only when: the behavior exists in the code, it is reachable in the UI
(or the API for backend features), the i18n guard passes, and at least one automated probe
exercises it. Anything less stays 🟡 with a note in the README row.

---

## 5. Tracking

- This file: phase log (append a dated entry per landed phase with evidence).
- `README.md` §20: the authoritative per-feature status table.
- `docs/wishlist-200.md`: the verbatim source, never edited.
