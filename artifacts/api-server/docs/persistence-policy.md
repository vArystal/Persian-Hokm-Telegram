# Persistence Policy

Applies to every mutation path in the API server. This policy is normative:
violations in new code must not survive review, and existing violations are
treated as bugs.

## MUST be awaited before returning success (user-visible state, economy, match state)

- `saveMatch` on any play/trump/bid/rematch/settlement.
- `saveProfile` after any coins/gems/rating/XP change.
- `saveInventoryItem` before the purchase response.
- `saveTransaction` before any balance-returning response.
- `savePurchaseRequest` before granting.
- `saveRewardState` before the daily claim response.
- `saveWheelSpin` before the spin response.
- `saveReferral` before the redeem response.

## MAY be fire-and-forget (audit, analytics, non-critical notifications)

- `recordAudit`
- `notify` (in-app)
- `pushActivity`
- `adminNotify`
- `saveNotification`

## FORBIDDEN in new code

- `void saveMatch(...)` in a mutation handler. The only allowed `void` is on
  best-effort audit/notify calls.
