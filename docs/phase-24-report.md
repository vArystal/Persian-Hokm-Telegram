# Phase 24 Report — VIP Stars Subscription + Seasonal Battle Pass

Commit: `0cc81de` (pushed to `main`, remote `github`; Railway auto-deploy verified live)

## Scope

Monetization layer: a recurring VIP subscription and a weekly-reset seasonal battle pass, both paid with Telegram Stars, plus the admin tooling and shop hooks that support them.

## Database (migration 0007, `EXPECTED_TABLES` -> 23)

- `players.vip_until` (timestamptz, nullable) — active subscription expiry.
- `season_pass_progress` — `(player_id, season_id)` -> points.
- `season_pass_claims` — one row per `(player_id, season_id, tier, track)`; the claim ledger.
- `vip_purchases` — audit trail of successful Stars payments.

## lib/seasonpass.ts

- Seasons are ISO weeks: `season-2026-W38` / «فصل 2026-W38», Monday 00:00 Tehran -> next Monday.
- 18 tiers, first at 25 points; free and premium tracks (coins, some gems).
- Points: 10 per settled hand, +100 match win, +30 match loss — hooks in `settleHand` (human loop) and `settleMatch` (bots excluded).
- In-memory points cache per player+season; claims go straight to the DB ledger (duplicates rejected).
- `claimPassTier` check order: permission first (premium -> 403), then points (-> 400), then duplicate (-> 400).

## VIP

- `isVipActive(player)` — `vip_until` in the future.
- Wheel: `vipMultiplier` 1 -> 2 for VIPs (`/api/rewards/wheel` exposes it).
- Shop: 2 VIP-only items (`frame-peacock`, `table-persian-garden`) — hidden from the catalog for non-VIPs; purchase returns 403.
- Admin: `POST /api/admin/players/:id/vip-grant` `{days}`, `POST /api/admin/players/:id/pass-premium-grant`.

## Stars payments

- `POST /api/vip/subscribe` (XTR 500 / 30 days) and `POST /api/season-pass/premium/purchase` (XTR 250) — both `createInvoiceLink` server-side; return `invoiceLink`.
- Bot `successful_payment` handler parses the `charge.payload` (minted server-side) and grants VIP (30 days, stacked on `vip_until`) or the premium track for the current season; every payment rows into `vip_purchases`.
- Without a bot token both endpoints degrade to a clean 400.

## API surface (all in `lib/api-spec/openapi.yaml` -> codegen)

`GET /season-pass`, `POST /season-pass/claim`, `POST /season-pass/premium/purchase`, `POST /vip/subscribe`, vip fields on `GET /profile/me`, the two admin grants.

Spec debt fixed: Phase 23's partner schemas were hand-patched into the generated zod file; they now live in the spec and regenerate canonically (`AcceptPartnerInvitationParams` / `DeclinePartnerInvitationParams` / shared response shape), and `hokm.ts` imports those names.

## Web (Mini App)

`SeasonPassCard` on Home (after the wheel): VIP strip (active-until or subscribe CTA -> invoice link), season-points progress bar, premium-unlock CTA, scrollable 18-tier list with per-track claim buttons and claimed/locked states. New `pass.*` fa keys in `i18n.fa.generated.ts`.

## Verification

- Smoke 253/253 green on a fresh DB (`run-smoke.sh --fresh-db`), incl. the new Phase 24 section: fresh state, 18 tiers, claim validation (400/403), admin grants, wheel x2, VIP catalog visibility + 403 purchase, points from a real 4-seat match (140 pts), first-claim payouts, duplicate rejection, tier claim flags, Stars invoices.
- Prod verified live: `/api/season-pass` serves season 2026-W38; profile `vipActive/vipUntil`; wheel multiplier 1; VIP items hidden; claim 400/403; real Stars invoice links minted for both products.
- Two bugs caught by the first smoke run and fixed: claim check order (points gate shadowed the 403) and the smoke's purchase path (`/shop/items/:id/purchase`, not `/shop/purchase`).
