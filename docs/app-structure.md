# Hokm Arena — Complete Application Structure & Information Architecture

The single source of truth for every tab, section, page, and flow of the
application: what each area is, what users do there, how it connects to the
rest, and the states it must handle. Written for a developer or AI agent who
needs to extend, restyle, or rebuild any part of the product.

Status key: **[LIVE]** exists today · **[PLANNED]** defined in the 200-item
wishlist (`docs/wishlist-200.md`), not yet built.

---

## 0. Navigation Model [LIVE]

The app is a single React SPA (routes via wouter) served inside the Telegram
Mini App (and in browsers). Global layout:

- **App shell** (`arena-shell grain`): full-height, RTL-first, safe-area aware,
  carpet-crimson identity. Locale context (fa default, en toggle) drives all
  copy.
- **Routes:** `/` Home · `/rooms` Room browser + create · `/table/:id` Game
  table · `/replay/:id` Replay · `/profile` Profile · `/rankings` Rankings ·
  `/shop` Shop · `/admin` Admin · 404 fallback.
- **Entry gating (`Gate`)**: `connecting` → boot splash · `anonymous` →
  **Welcome Carpet** (§1) · authenticated + `needsNameChoice` → Welcome
  Carpet at the name step · authenticated + `needsOnboarding` → Onboarding
  (§2) · otherwise → the Router.
- **In-app navigation**: cards/buttons with wouter `Link`s; the table is
  deliberately exit-guarded (leaving mid-match relies on the server's
  reconnect-grace + bot fill, not a confirm dialog).

---

## 1. Entry: Welcome Carpet & Identity [LIVE — redesigned 2026-09-17]

**High level.** The first screen of the product is a game, not a form: a
deep carpet-crimson ground with a woven lattice, an ornamental gold border
band, edge shadows, and a shamseh medallion behind the title «حُکم آرنا».
A live typing animation writes the welcome line; then a single gold CTA
appears: **«ورود به بازی»**.

**More →**

- **Purpose.** Establish the Persian Hokm identity in the first second, and
  defer ALL identity friction until after the user has chosen to enter.
- **Flow.**
  1. **Intro.** Typing line (skips instantly under `prefers-reduced-motion`),
     then the Enter button fades in. Telegram users are already silently
     authenticated by the time they see this screen (auto-auth fix — see
     §1.1).
  2. **Telegram users** (detected via `window.Telegram.WebApp.initData`):
     the account was created with a generated unique identifier
     `HokmTestXXXXX` (HokmTest + 5 random digits; designed to be replaceable
     by a future username system). The app then **asks** — it never assumes:
     «در بازی با همین نام بگویند؟» showing the detected Telegram name.
     - **بله، همین نام** → PATCH `/profile/me {name}` → onboarding.
     - **نام دیگری می‌خواهم** → free input with live validation.
  3. **Browser users**: nothing is auto-assigned. The app asks
     «در بازی چه نامی برایت بگذاریم؟»; the user must type a name, which
     creates a **guest** session (`POST /auth/guest`).
  4. **Onboarding** (§2) → main application.
- **Name validation (both ends).** 2–24 chars; Persian/English letters,
  spaces, ZWNJ (نیم‌فاصله); no digits/symbols/emoji; profanity rejected
  (mirrored Persian/English severe-word lists; server is the authority,
  client pre-checks for instant feedback). Rejection shows a clear Persian
  reason; the user can retry freely.
- **States.** Connecting splash; Telegram-failed fallback (guest path with a
  note); server validation error; double-submit guard (pending spinner).
- **Connections.** Auth context (`auth.tsx`): `status`, `needsNameChoice`,
  `suggestedName`, `needsOnboarding`, `loginGuest`, `chooseName`,
  `markOnboarded`.

### 1.1 Telegram auto-authentication [LIVE — fixed 2026-09-17]

- **Root cause of the old bug:** `index.html` did not load
  `https://telegram.org/js/telegram-web-app.js`. Without it,
  `window.Telegram.WebApp` is undefined and `initData` never exists — so the
  client could never even attempt Telegram login. The script is now loaded
  in `index.html`.
- **Boot order (`AuthProvider`):** on load → call `WebApp.ready()`/`expand()`
  → if `initData` exists, `POST /auth/telegram` (HMAC-verified server-side) →
  adopt session → else stored token → else anonymous (Welcome Carpet).
- **Server behavior (`upsertTelegramUser`)**: find-or-create by `tg-<id>`.
  New accounts get the `HokmTestXXXXX` identifier + the Telegram name
  returned separately as `suggestedName` (never auto-applied). **Existing
  accounts keep their chosen game name forever** — the Telegram name no
  longer overwrites it on login.

---

## 2. Onboarding [LIVE]

**High level.** A five-step walkthrough between identity and the main app —
big icons, one idea per step, progress dots, 0.28 s transitions, skip
always visible.

**More →**

- **Steps.** 1) میدان حکم — teams, Hakem, trump, 7 hands · 2) میزها و
  بازی‌ها — quick match, private rooms, stakes, ranked, Shelem · 3) مسیر
  پیشرفت — XP, 201 achievements, missions, wheel, season pass, shop · 4)
  هم‌بازی‌ها — Yar partner, chat, phrases, friends, clans · 5) همین حالا
  شروع کن — CTA «شروع بازی».
- **Completion.** Sets `localStorage hokm_onboarded_v1` and the auth context's
  `needsOnboarding=false`; the Gate then renders the Router. Returning
  players on a fresh device see onboarding only (no welcome carpet, no name
  step).
- **Future.** [PLANNED] An interactive tutorial with a Persian-miniature
  narrator and practice hands (wishlist 71/72/182) will follow this sequence.

---

## 3. Home / Main Lobby [LIVE] — route `/`

**High level.** The dashboard: identity strip (avatar + frame, name, level
title, currencies), the day's engagement loop (daily reward, wheel, season
pass, missions), quick-match entry, room browser, and rankings preview.

**More →**

- **Purpose.** Answer "what can I do right now?" in one scroll: claim,
  spin, queue, or browse tables.
- **Components (top→bottom).** Profile strip · currency badges (coins/stars/
  gems) · DailyRewardCard (7-day escalating calendar; claim is idempotent) ·
  WheelCard (Charkh-e Falak; one free daily spin, VIP ×2) · SeasonPassCard
  (current ISO-week season, 18 tiers, free/premium tracks) ·
  QuickMatchCard (queue join, ranked toggle) · RoomsList (open rooms with
  stake/mode/players, join/ready/start actions, bot-fill banners) ·
  RankingsPreview (top ladder rows).
- **States.** Every card carries its own skeleton + `ErrorBanner` with
  retry; claim buttons disable while pending; daily/wheel cards show
  "come back tomorrow" after claim.
- **Connections.** Room join → `/room` flow inside Rooms; rankings preview →
  `/rankings`; every claim hits the economy ledger (audit-grade).

---

## 4. Play Hub [LIVE] — route `/rooms` + quick match

**High level.** Where a table is found or made: Quick Match (auto
matchmaking), the room browser, Create Room, and Join-by-code.

**More →**

- **Quick Match.** `POST /quick-match/join` seats the player into a waiting
  pool; at 4 players the table auto-starts. In **ranked** quick-match, Yar
  partners are seated together (blue 0+2). Queue position, found-table, and
  leave actions are surfaced live.
- **Create Room.** Options: name, mode (`classic`/`shelem`), stake coins,
  ranked/unranked. Produces an invite code.
- **Join Room.** From the browser list, by invite code, or by room link
  (deep `t.me` links [PLANNED]).
- **Room Lobby.** Four seat slots with ready toggles, host controls
  (start), stake display, invite-code sharing, bot-fill proposal banner +
  unanimous vote (fills the seat with a ready bot and auto-starts; declining
  cools the room down).
- **States.** Empty (no open rooms → create CTA), full rooms (join
  disabled), in-play rooms («در حال بازی» → watch or enter own table),
  bot-fill pending, host-left edge handled by sweeps.
- **Economy invariant.** Join debits + escrows the stake; the synchronous
  room-status claim in `startRoomMatch` makes double-start/double-debit
  impossible.

---

## 5. Game Table [LIVE] — route `/table/:id`

**High level.** The core screen: a Persian felt (skin-driven), four seats,
team scores with animated counters and 7-slot pip tallies, hakem crown
chips, the trick landing zone, the fanned hand, trump chooser or Shelem
auction, chat + quick phrases, and the turn countdown.

**More →**

- **Layout (top→bottom).** Back-to-lobby · team score zone (Lalezar
  animated scores + pips + countdown bar) · the felt (vignette, breathing
  landing zone, 3 opponent seats + own-hand bar; turn pulse ring; bot and
  hakem badges) · trick zone (played cards fan toward their owner) · hand
  fan (arc; on your turn legal cards raise, illegal drop and dim) · chat
  panel with quick-phrase chips from your equipped pack.
- **Overlays.** Hakem trump chooser (4 suit tiles) · Shelem auction panel
  (bid 7–13 / pass, current-bid chip, contract banner) · hand-won and
  match-result banners with rematch · bot-fill banner during lobby.
- **Spectators.** Same screen, read-only: play/bid/trump/chat all rejected
  (engine-level, 403 before turn checks); presence-driven "watching" seat
  chips. [PLANNED] lobby spectate list + anti-cheat delay.
- **Timers & abandonment.** `TURN_TIMEOUT_MS` auto-plays (Hakem timeout
  auto-declares trump); offline seats are held + auto-played for the
  reconnect grace, then bot-replaced (unranked).
- **States.** waiting-for-trump, bidding, mid-trick, hand-end, match-end,
  reconnecting banner, opponent-left (bot takes over).
- **Connections.** Full authoritative snapshots over SSE
  (`GET /tables/:id/events`); every mutation (`play|trump|bid|chat|rematch`)
  re-renders from `viewFor` — the client never computes game state.
- [PLANNED] Signature upgrades: Hakem's Choice Theater trump ceremony,
  slow-mo winning-card replay, last-trick review, celebration effects.

---

## 6. Player Profile [LIVE] — route `/profile`

**High level.** The player's home base: stats, achievements, collection,
cosmetic inventory + equipping, partner card, referral card, and privacy.

**More →**

- **Sections.** Identity hero (name, avatar + frame, level title, XP bar,
  collection %) · Stats (wins, rating, streaks, Hakem breakdowns, per-suit
  trump metrics) · Achievements (unlocked/total/percent over the 201-def
  catalog) · Inventory + six equip slots (card back, table skin, avatar
  frame, table prop, phrase pack, profile banner; equipping re-snapshots on
  the next match start) · PartnerCard (Yar) · ReferralCard (code, share,
  redeem) · PrivacyCard (GDPR export download, destructive delete with
  confirm) · Settings (§12).
- **States.** Empty partner/referral slots with invite CTAs; destructive
  flows double-confirm; errors via banners.
- **[PLANNED]** Titles under the name, avatars/character skins, head-to-head
  records, Hall of Fame, seasonal league rank.

---

## 7. Social Systems [LIVE]

- **Yar (یار) fixed partners.** Invite/accept/decline/dissolve with loyalty
  rules; shared pair rating (+12/−8, floor 0); W–L ticked once per ranked
  match; ranked quick-match seats partners together; top-12 board on
  Rankings.
- **Friends.** Add/list friends; match-end notifications.
- **Clans (Dowreh).** Create/join/leave/roster. [PLANNED] clan chat,
  leaderboards, wars, treasury, club tournaments.
- **Table chat.** Rate-limited, profanity-filtered (severe rejected, mild
  masked) with `{text}`; quick phrases with `{phraseId}` validated against
  the sender's seat snapshot (foreign pack/bad index/no pack ⇒ 400,
  bypasses profanity, rate limit applies).
- **Reports & blocks.** Report a player → admin resolution queue → audit
  trail.
- **Presence.** SSE/auth/heartbeat driven; online dots on seats and lobby.
- **[PLANNED]** Emote wheel, reactions, voice chat, Stars gifting, Telegram
  share cards/stories, birthday rewards, team emblems.

---

## 8. Competitive: Rankings & Tournaments [LIVE]

- **Rankings (`/rankings`).** Player ladder (rating), top Yar partnerships,
  tournament standings. [PLANNED] country/city/friends boards, Hall of Fame,
  "Ostad" badge for top 100, live brackets with spectate links.
- **Tournaments.** Weekly cadence, Stars/coin entry fees debited into a
  prize pool (prize-entry ledger), standings on Rankings. [PLANNED] Swiss,
  knockout, monthly, team-registration formats.

---

## 9. Progression & Rewards [LIVE]

- **XP & levels.** XP per hand/match; rank titles تازه‌وارد → شاهنشاه
  (L40). [PLANNED] 100-level naming set, level-up rewards, prestige.
- **Achievements.** 201 definitions: 50 base + 30 tier families (generated
  fa titles, rewards `min(5000, base×(i+1))`) + per-suit trump tiers +
  Tehran-season defs. Progress evaluated at hand end and match end;
  collection % on the profile.
- **Missions & quests.** Daily missions (idempotent claims) + calendar-week
  quests.
- **Season Pass.** ISO-week seasons, 18 tiers × free/premium tracks;
  points 10/hand, +100 win, +30 loss (bots excluded); premium purchase via
  Stars (250 XTR).
- **Lucky wheel & daily bonus.** Charkh-e Falak daily spin (VIP ×2);
  7-day escalating login calendar. [PLANNED] hourly chest, first-win bonus,
  streak multiplier, milestone chests.
- **Match history & replay.** Every play logged server-side; history list +
  `/replay/:id` playback surface. [PLANNED] full replay theater, GIF share.

---

## 10. Shop & Economy [LIVE]

- **Currencies.** Coins (soft) · Stars/XTR (hard — VIP 500/30d, pass
  premium 250, item prices) · Gems.
- **Shop (`/shop`).** Catalog by category (card backs, table themes,
  frames, props, phrase packs, banners, chat bubbles, celebrations) with
  rarity chips (عادی/کمیاب/حماسی/افسانه‌ای) and coin/gem/Stars pricing;
  VIP-only items hidden + 403; purchase is double-click safe
  (`purchaseInFlight` lock + idempotency).
- **VIP.** 500 XTR/30 days: wheel ×2, VIP-only items, admin grants;
  `vip_until` persisted.
- **Ledger.** Append-only transaction history; admin grants and economy
  actions fully audit-logged.
- **[PLANNED]** deck face themes, more designs per cosmetic type, bundles,
  gifting, rotating daily shop, try-before-buy, crafting, numbered limited
  editions.

---

## 11. Notifications [LIVE]

In-app notification list (friend joins, match events, rewards). Delivered
through the session; no push channel yet. **[PLANNED]** Telegram bot push
("Your turn", tournament starts, daily chest ready), channel integration.

---

## 12. Settings [LIVE] — inside Profile

- **Language.** fa/en runtime toggle (`PATCH /profile/me {locale}`).
- **Accessibility.** Colorblind-safe suits · left-handed layout ·
  reduced-motion (globally honored, incl. the new entry animations) ·
  SFX mute toggle (synthesized cues only; no music). [PLANNED] large-card
  and high-contrast modes.
- **Privacy.** GDPR export/delete card (§6).
- **[PLANNED]** cloud-synced settings across devices, sound mixer, update
  prompt with changelog, feedback-to-bot button.

---

## 13. Admin Panel [LIVE] — role-gated, route `/admin`

- **Capabilities.** Ban/unban · coin/item/XTR grants · VIP + pass-premium
  grants · tournament control · report resolution · audit log · analytics
  dashboard (Tehran-day DAU, matches/day, average session length).
- **States.** Unauthorized users never see the route; every action lands in
  `audit_entries`. [PLANNED] live economy tuning, shop management UI,
  A/B experiments.

---

## 14. Planned Future Sections (not yet built)

From the 200-item wishlist — each is specced in `docs/wishlist-200.md`:
regional city skins & seasonal event surfaces (Nowruz/Yalda), the
Hakem Choice Theater, daily challenge & solo puzzle modes, interactive
tutorial & practice mode, onboarding-miniature narrator, card museum,
regional derby, family (kid-safe) tables, mentor system, signature card
editor, and the Hokm story mode.

---

## Appendix — Screen/Route map

| Route | Screen | Auth |
|---|---|---|
| — (pre-router) | Welcome Carpet → Name → Onboarding | public |
| `/` | Home / Lobby | session |
| `/rooms` | Play hub: browser, create, quick match | session |
| `/table/:id` | Game table (player or spectator) | session |
| `/replay/:id` | Replay view | session |
| `/profile` | Profile + settings + privacy | session |
| `/rankings` | Ladder, partnerships, tournament standings | session |
| `/shop` | Shop & economy | session |
| `/admin` | Admin panel | admin role |
| `*` | 404 | public |


## 10. Account Persistence & Linking (2026-09-17, spec §10)

Hokm account = central entity; Telegram and Iranian phone number are pluggable
identity providers (`player_identities` table: provider + provider_key unique).
Telegram numeric user ID is the permanent identity key; username/first/last/
photo are mutable metadata refreshed on every login. Phone numbers normalize to
`+989xxxxxxxxx` (09…/98…/+989… accepted) and are OTP-verified (`otp_challenges`
stores only sha256 hashes; 5-min TTL, max 5 attempts, previous OTPs invalidated;
rate-limited; never returned by the API; anti-enumeration on the anonymous
recovery request). SMS delivery is pluggable — Kavenegar wired via
KAVENEGAR_API_KEY; without it the endpoint returns 503 and the code is only
logged server-side.

Routes: GET /account/identities, POST /account/telegram/link (explicit UI
consent; never silent), POST /account/phone/request-otp, POST
/account/phone/verify, DELETE /account/identities/:id (UI warns on the last
recovery method), POST /auth/phone/request-otp + /auth/phone/verify
(anonymous recovery → session token). Public profiles never expose phone
numbers, Telegram IDs, or internal account IDs.

Web: after the name choice the flow passes an Account Persistence screen
(«حسابت را امن نگه دار» — link Telegram, verify phone, or skip) before
onboarding; Settings → Account hosts the Connected Accounts panel with
masked phone display and unlink-with-warning; the guest-name screen offers
account recovery via verified phone.


## 11. Main Home Page & Persistent Bottom Navigation (2026-09-17, spec §11)

Permanent five-tab bottom nav (Home, Social, PLAY center-emphasized gold
orb, Ranking, Profile) — always visible, safe-area aware, active-state
highlight, works on desktop too (identity kept bottom-oriented). The old
hamburger + sidebar were removed; Shop and Help live in the topbar.

Play tab (/play): carpet-night hero «بازی حُکم» + three game-mode cards.
Quick Match = casual free (existing queue, ranked toggle hidden — variant
'casual'). Ranked Match = ranked queue (variant 'ranked') behind an
explicit confirm sheet; coin-stake fee tables remain the Rooms flow (the
fee-based, server-atomic economy — stake debits at match start, settled
server-side; the ranked queue itself is rating-only by design). Friends =
creates a free private table (classic, stake 0) — zero-economy private
play per spec 11.13/11.14; private-stakes escrow (11.15/11.16) is a
documented future item. Open-tables list + link to full Rooms management
below the cards.

Social tab (/social): PartnerCard (Yar system) + private-games and
rankings links. Home/Rooms/Shop/Rankings/Profile pages unchanged — this
was a restructure, not a feature-removal pass.


## 12. Unified Match Setup (2026-09-19, spec §12)

All three Play mode cards now open ONE reusable GameSetup screen (initial
mode = the card tapped). GameModeSelector at top: three compact pills
(Zap/Trophy/Users), active = raised gold gradient + filled dot, inactive
dimmed at 55% — switchable inline without going back. Mode-aware forms
render with a keyed fade (key={mode}) so switching feels like the same
table reconfiguring: Quick = casual info card; Ranked = real profile data
(levelTitle + rating + coins balance) + rules; Friends = real friend list
from GET /friends (search filter, online dots, tap-to-select) + room
name + classic/shelem format + private/free privacy note. MatchSummary
carpet-border panel shows Entry/Coins/XP/Rank rows per mode. Primary
action relabels per mode (جست‌وجوی حریف / ورود به رتبه‌دار / ساخت میز
دوستانه), disabled until Friends has name+friend. Quick/Ranked action →
searching state: pulse banner + existing QuickMatch queue panel (variant
casual/ranked) + back-to-config. Friends action → POST /rooms (stake 0)
→ navigate /rooms. Input preserved across mode switches (state lives in
GameSetup); no fee state exists to leak across modes (ranked queue is
entry-free; coin-stake fee tables remain the Rooms flow per Phase 11).
Old ranked confirm sheet removed (superseded by setup screen).
