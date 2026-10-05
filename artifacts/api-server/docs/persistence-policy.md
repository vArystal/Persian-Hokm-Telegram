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

## Failure contract (REM-002, 2026-10-05)

`saveProfile` and `saveMatch` **re-throw on failure** (approach (a) of the
REM-002 review). A failed write is no longer warn-logged and swallowed; it
throws `PersistenceWriteError` (lib/persistence-error.ts) carrying
`action` ("saveProfile" | "saveMatch"), `subjectId` (playerId / tableId) and
the Postgres error `code` — never tokens, DSNs or SQL text.

Route contexts (HTTP response available):

- An async route handler that lets the error propagate is answered by the
  central error middleware with **503** and the Persian message
  "ذخیره‌ی تغییرات روی سرور الان ممکن نیست؛ لطفاً کمی بعد دوباره تلاش کن."
  (express 4 does not forward async rejections by itself; the shim in
  routes/async-handler-patch.ts wraps async handlers so rejections reach
  that middleware instead of hanging the request).
- Route handlers that wrap their body in try/catch to map business errors to
  400 MUST use `respondWithCaughtError(res, error)` as their catch shape —
  it re-surfaces `PersistenceWriteError` as the 503 instead of letting a
  failed write masquerade as a 400 "business as usual".
- `/rewards/daily` additionally rolls the in-memory claim back (coins + claim
  state) before re-throwing, so a refused claim can be retried cleanly.

Background / timer contexts (no HTTP response — **documented deliberate
exception**, best-effort):

- `initTimers` `onHandComplete` / `onGameComplete` wrappers in routes/hokm.ts
  catch and log a structured error; the in-memory match stays live and the
  next successful write re-persists the missed snapshot.
- The bot-maintenance sweep isolates one room's failed `replaceSeatWithBot`
  so the rest of the sweep continues (the in-memory seat replacement already
  happened; the next successful `saveMatch` re-persists it).
- `settleLadderPayouts` keeps its void-catch: it is idempotent via the
  payout ledger and retried on the next sweep tick.

Test hook (never on in production):

- `HOKM_FORCE_DB_FAILURE=1` boots the server with the injection switch ON;
  `POST /admin/test-tools/db-failure {enabled}` toggles it at runtime
  (admin-gated). While ON, `saveProfile`/`saveMatch` throw before touching
  Postgres, simulating a dead database without corrupting data. The smoke
  suite (TEST-004) proves a failed write answers 503 with a Persian message
  and the in-memory balance is not mutated.

Concurrent-start guarantee (TEST-007):

- `startRoomMatch` claims the room status synchronously (first statement,
  no await before the claim), so on the single-threaded event loop exactly
  one concurrent `/rooms/:id/start` can win. A losing request now fails
  visibly with **409** "این میز از قبل شروع شده است." — the previous silent
  return answered 200 for a room another request had already started. The
  smoke suite issues two truly parallel starts and audits both the balances
  and the stake ledger rows (exactly one debit per member).
