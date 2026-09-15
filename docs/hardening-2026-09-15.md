# Hardening Fixes — 2026-09-15 (pre-Phase-29)

Surgical fixes for the P0 + P1 findings from the 2026-09-15 bug hunt, applied
**before** the Phase 29 UI pass. Backend only — no API contracts, routes, or
game logic touched. Per the owner's instruction, verified with a fast pass
(typecheck + build + boot + targeted live probes), not the full smoke suite.

## Fixed

| # | Severity | Bug | Fix |
|---|---|---|---|
| 1 | **P0** | `saveProfile()`'s `onConflictDoUpdate` set omitted `vipUntil` — a profile UPDATE after a paid VIP purchase silently dropped the subscription; restart lost VIP. | `vipUntil: profile.vipUntil ?? null` added to the update set (`lib/persistence.ts`). Insert path was already correct. |
| 2 | **P1** | `redeemReferral()` cached its dedupe draft **before** validating; any throw (wrong code, already-referred) left the draft cached forever — the invitee could never redeem, even with a corrected code. | Body wrapped in try/catch; on error the draft is removed from the cache **only if it is still this attempt's draft** (concurrency-safe). Concurrency dedupe untouched. |
| 3 | **P1** | `startRoomMatch()` had no room-status guard — a double-tapped `/start` or a `/start` racing the unanimous bot-fill approval debited every member's stake **twice**. | Synchronous claim: if status is not `در انتظار`/`آماده‌ی شروع` it no-ops; otherwise status flips to `در حال بازی` *before* any debit, and the insufficient-funds path rolls it back so the room stays startable. |
| 4 | **P1** | Shop purchase had an await between the owned-check and the debit — a fast double-click double-spent. | In-process `purchaseInFlight` lock: one purchase per player at a time; the second concurrent request gets a 400 immediately. |
| 5 | **P1** | SSE `cleanup()` could run twice (heartbeat write-error **and** res-close) — double `closeConnection`, and the second run could evict a *newly built* subscriber set from the map, killing broadcasts. | `cleanedUp` idempotency guard + the map entry is deleted only if it still **is** this attempt's set (`tableSubscribers.get(id) === set`). Applied to both the table and room streams. |

## Verification (fast pass — full smoke intentionally skipped per owner)

- `pnpm run typecheck` — clean, all packages.
- `pnpm --filter @workspace/api-server run build` — clean.
- Production build boots; `/api/healthz` returns `{"status":"ok"}`.
- **Live probe — double purchase**: two parallel `POST /shop/items/prop-tea-glass/purchase` → exactly one `200` with the item, one `400 «خرید در حال انجام است»`. Before the fix both would have debited.
- **Live probe — referral poison**: redeem a garbage code → clean `«چنین کد معرفی‌ای پیدا نشد»`; immediately redeem a real code → **success** (+50 coins). Before the fix the invitee was permanently blocked after the first failed attempt.
- **Live probe — dedupe intact**: after a successful redeem, a second redeem still returns `«هر بازیکن فقط یک بار می‌تواند کد معرفی بخورد»`.

## Not fixed here (P0/P1s only — the P2 list from the bug hunt remains deferred)

GDPR delete non-transactional, orphaned rooms/clans rows, quickmatch
`matchedRooms` leak, rate-limit map growth, `access_token` in error logs,
tournament fee not ledgered, lazy prize settlement, restart dropping
mid-break matches, and the small frontend nits.

The full smoke suite should be re-run at the end of Phase 29 (it touches
`App.tsx` heavily) to re-confirm the whole regression — these backend fixes
will be covered by that run.
